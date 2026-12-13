import { strToU8, zipSync } from 'fflate';

const xmlStart = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeRelationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageNamespace = 'http://schemas.openxmlformats.org/package/2006';
const spreadsheetContentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

const styles = `
  <styleSheet xmlns="${spreadsheet}">
    <fonts count="2">
      <font><sz val="11"/><name val="Calibri"/></font>
      <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    </fonts>
    <fills count="3">
      <fill><patternFill patternType="none"/></fill>
      <fill><patternFill patternType="gray125"/></fill>
      <fill><patternFill patternType="solid"><fgColor rgb="FF214653"/><bgColor indexed="64"/></patternFill></fill>
    </fills>
    <borders count="2">
      <border><left/><right/><top/><bottom/><diagonal/></border>
      <border><left/><right/><top/><bottom style="hair"><color rgb="FFD5DEE2"/></bottom><diagonal/></border>
    </borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="3">
      <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
      <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
        <alignment vertical="center" wrapText="1"/>
      </xf>
      <xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1">
        <alignment vertical="center" wrapText="1"/>
      </xf>
    </cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`;

function escapeXml(value) {
  return value.toWellFormed().replace(/[&<>"']/g, (character) => entities[character]);
}

function xlsxText(value) {
  // A literal _xNNNN_ must survive Excel's own string-escape processing.
  const escaped = value.replace(/_x[\da-f]{4}_/gi, (sequence) => '_x005F_' + sequence.slice(1));
  return escapeXml(escaped.replace(/[\u0000-\u0008\u000b\u000c\u000d\u000e-\u001f\ufffe\uffff]/g, (character) => (
    '_x' + character.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '_'
  )));
}

function columnName(index) {
  let column = '';
  for (let number = index + 1; number; number = Math.floor((number - 1) / 26)) {
    column = String.fromCharCode(65 + (number - 1) % 26) + column;
  }
  return column;
}

function worksheet({ columns, rows }, sharedString) {
  const allRows = [columns.map(([header]) => header), ...rows];
  const grid = allRows.map((row, index) => {
    const number = index + 1;
    const header = number === 1;
    const cells = columns.map((_, column) => {
      const value = row[column];
      const info = `r="${columnName(column)}${number}" s="${header ? 1 : 2}"`;
      if (value === undefined || value === null || value === '') return `<c ${info}/>`;
      return `<c ${info} t="s"><v>${sharedString(String(value))}</v></c>`;
    }).join('');
    return `<row r="${number}" ht="${header ? 24 : 30}" customHeight="1">${cells}</row>`;
  }).join('');
  const widths = columns.map(([, width], i) => (
    `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`
  )).join('');

  return `
    <worksheet xmlns="${spreadsheet}">
      <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
      <dimension ref="A1:${columnName(columns.length - 1)}${allRows.length}"/>
      <sheetViews><sheetView workbookViewId="0">
        <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
        <selection pane="bottomLeft" activeCell="A2" sqref="A2"/>
      </sheetView></sheetViews>
      <sheetFormatPr defaultRowHeight="15"/>
      <cols>${widths}</cols>
      <sheetData>${grid}</sheetData>
      <pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
      <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
    </worksheet>`;
}

function relationship(id, type, target) {
  return `<Relationship Id="${id}" Type="${officeRelationships}/${type}" Target="${target}"/>`;
}

function override(part, contentType) {
  return `<Override PartName="/${part}" ContentType="${contentType}"/>`;
}

export function writeWorkbook({ title, sheets }) {
  const files = {};
  const sharedStrings = new Map();
  let stringCount = 0;
  function sharedString(value) {
    stringCount++;
    if (!sharedStrings.has(value)) sharedStrings.set(value, sharedStrings.size);
    return sharedStrings.get(value);
  }

  for (const [index, sheet] of sheets.entries()) {
    files[`xl/worksheets/sheet${index + 1}.xml`] = worksheet(sheet, sharedString);
  }
  const workbookSheets = sheets.map(({ name }, i) => {
    const id = i + 1;
    return `<sheet name="${escapeXml(name)}" sheetId="${id}" r:id="rId${id}"/>`;
  }).join('');
  const printTitles = sheets.map(({ name }, i) => {
    const range = "'" + name.replace(/'/g, "''") + "'!$1:$1";
    return `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${escapeXml(range)}</definedName>`;
  }).join('');
  const sheetRelationships = sheets.map((_, i) => (
    relationship(`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`)
  )).join('');
  const sheetTypes = sheets.map((_, i) => (
    override(`xl/worksheets/sheet${i + 1}.xml`, spreadsheetContentType + '.worksheet+xml')
  )).join('');
  const strings = Array.from(sharedStrings.keys(), (value) => (
    `<si><t xml:space="preserve">${xlsxText(value)}</t></si>`
  )).join('');

  Object.assign(files, {
    '[Content_Types].xml': `
      <Types xmlns="${packageNamespace}/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        ${override('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml')}
        ${override('xl/workbook.xml', spreadsheetContentType + '.sheet.main+xml')}
        ${override('xl/styles.xml', spreadsheetContentType + '.styles+xml')}
        ${override('xl/sharedStrings.xml', spreadsheetContentType + '.sharedStrings+xml')}
        ${sheetTypes}
      </Types>`,
    '_rels/.rels': `
      <Relationships xmlns="${packageNamespace}/relationships">
        ${relationship('rId1', 'officeDocument', 'xl/workbook.xml')}
        <Relationship Id="rId2" Type="${packageNamespace}/relationships/metadata/core-properties" Target="docProps/core.xml"/>
      </Relationships>`,
    'docProps/core.xml': `
      <cp:coreProperties xmlns:cp="${packageNamespace}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:title>${escapeXml(title)}</dc:title><dc:creator>Tasta</dc:creator>
      </cp:coreProperties>`,
    'xl/workbook.xml': `
      <workbook xmlns="${spreadsheet}" xmlns:r="${officeRelationships}">
        <bookViews><workbookView activeTab="0"/></bookViews>
        <sheets>${workbookSheets}</sheets>
        <definedNames>${printTitles}</definedNames>
      </workbook>`,
    'xl/_rels/workbook.xml.rels': `
      <Relationships xmlns="${packageNamespace}/relationships">
        ${sheetRelationships}
        ${relationship(`rId${sheets.length + 1}`, 'styles', 'styles.xml')}
        ${relationship(`rId${sheets.length + 2}`, 'sharedStrings', 'sharedStrings.xml')}
      </Relationships>`,
    'xl/styles.xml': styles,
    'xl/sharedStrings.xml': `<sst xmlns="${spreadsheet}" count="${stringCount}" uniqueCount="${sharedStrings.size}">${strings}</sst>`,
  });
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, xml]) => (
    [path, strToU8(xmlStart + xml.trim())]
  ))));
}
