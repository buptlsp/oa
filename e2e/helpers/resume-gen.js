/** 生成含中文姓名/手机号/邮箱的 DOCX 简历（python3 zipfile），供上传测试使用 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

function generateResume(filePath, { name, phone, email }) {
  const script = `
import zipfile, sys
name, phone, email = sys.argv[1], sys.argv[2], sys.argv[3]
doc_xml = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:body>
<w:p><w:r><w:t>姓名：{name}</w:t></w:r></w:p>
<w:p><w:r><w:t>电话：{phone}</w:t></w:r></w:p>
<w:p><w:r><w:t>邮箱：{email}</w:t></w:r></w:p>
<w:p><w:r><w:t>学历：本科（全日制）</w:t></w:r></w:p>
<w:p><w:r><w:t>教育经历：测试大学 计算机科学 2016-2020</w:t></w:r></w:p>
<w:p><w:r><w:t>工作经历：测试科技 后端工程师 2020-至今</w:t></w:r></w:p>
</w:body>
</w:document>'''
content_types = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>'''
rels = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>'''
with zipfile.ZipFile(sys.argv[4], 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', content_types)
    z.writestr('_rels/.rels', rels)
    z.writestr('word/document.xml', doc_xml)
`;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  execFileSync('python3', ['-c', script, name, phone, email, filePath]);
  return filePath;
}

module.exports = { generateResume };
