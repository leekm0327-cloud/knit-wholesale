import { crc32 } from "node:zlib";

const esc = (v: string) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** 숫자가 아닌 값은 모두 글자로 넣는다. 전화번호와 우편번호의 앞 0이 남고, '='로 시작해도 수식이 되지 않는다. */
const column = (i: number): string => (i >= 26 ? column(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + i % 26);
const cell = (v: string | number, at: string) => typeof v === "number" ? `<c r="${at}"><v>${v}</v></c>` : !v ? `<c r="${at}" s="1"/>` : `<c r="${at}" t="inlineStr" s="1"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", pack = "http://schemas.openxmlformats.org/package/2006";

/** 시트 몇 장짜리 엑셀 파일. 압축하지 않은 ZIP이라 라이브러리가 필요 없다. */
export function workbook(sheets: { name: string; rows: (string | number)[][] }[]): Buffer {
  const files: [string, string][] = [
    ["[Content_Types].xml", `<Types xmlns="${pack}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", `<Relationships xmlns="${pack}/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships xmlns="${pack}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    // 두 번째 모양(s=1)은 '텍스트' 서식이다. 엑셀에서 고쳐도 앞 0이 남는다.
    ["xl/styles.xml", `<styleSheet xmlns="${main}"><fonts count="1"><font><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0"/><xf numFmtId="49" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${i + 1}.xml`, `<worksheet xmlns="${main}"><sheetFormatPr defaultColWidth="18" defaultRowHeight="16"/><sheetData>${s.rows.map((r, n) => `<row r="${n + 1}">${r.map((v, c) => cell(v, column(c) + (n + 1))).join("")}</row>`).join("")}</sheetData></worksheet>`]),
  ];
  const body: Buffer[] = [], index: Buffer[] = []; let at = 0;
  for (const [path, xml] of files) {
    const name = Buffer.from(path), data = Buffer.from(head + xml), info = Buffer.alloc(26);
    info.writeUInt16LE(20, 0); info.writeUInt16LE(0x0800, 2); info.writeUInt16LE(0x21, 8); // 날짜는 1980-01-01
    info.writeUInt32LE(crc32(data), 10); info.writeUInt32LE(data.length, 14); info.writeUInt32LE(data.length, 18); info.writeUInt16LE(name.length, 22);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    body.push(Buffer.from("PK\x03\x04"), info, name, data);
    index.push(Buffer.from("PK\x01\x02"), Buffer.from([20, 0]), info, tail.subarray(0, 14), name);
    at += 30 + name.length + data.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1"); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, list, end]);
}
