/**
 * จุดเริ่มต้นของ Web App
 * - เปิดหน้า index.html
 * - อนุญาตให้ฝังใน Google Sites ได้
 */
function doGet(e) {
  return HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('ระบบค้นหาเกียรติบัตร')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * helper สำหรับ include ไฟล์ HTML ย่อย
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}
