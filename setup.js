/**
 * สร้างชีตพื้นฐาน + ตั้งหัวตาราง + seed คำถาม + ค่าเริ่มต้นระบบ
 */
function setupSheets() {
  ensureSheetWithHeaders_(SHEET_NAMES.CERTIFICATES, SHEET_HEADERS.Certificates);
  ensureSheetWithHeaders_(SHEET_NAMES.QUESTIONS, SHEET_HEADERS.Questions);
  ensureSheetWithHeaders_(SHEET_NAMES.RESPONSES, SHEET_HEADERS.Responses);
  ensureSheetWithHeaders_(SHEET_NAMES.SETTINGS, SHEET_HEADERS.Settings);

  seedDefaultQuestions_();
  seedDefaultSettings_();
}

function seedDefaultQuestions_() {
  var sheet = getSheetByNameOrThrow_(SHEET_NAMES.QUESTIONS);
  if (sheet.getLastRow() > 1) {
    return;
  }

  var rows = [];
  for (var i = 1; i <= 20; i++) {
    var qid = 'Q' + ('000' + i).slice(-3);
    var type = i <= 5 ? 'rating' : (i <= 12 ? 'radio' : 'textarea');
    var choices = '';

    if (type === 'radio') {
      choices = JSON.stringify(['เห็นด้วยมาก', 'เห็นด้วย', 'ปานกลาง', 'ไม่เห็นด้วย']);
    }

    if (type === 'rating') {
      choices = JSON.stringify({ min: 1, max: 5 });
    }

    rows.push([
      qid,
      'Part 1',
      'Section ' + (Math.floor((i - 1) / 5) + 1),
      'ทั่วไป',
      'คำถามตัวอย่างข้อที่ ' + i,
      type,
      choices,
      true,
      i,
      true
    ]);
  }

  sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

function seedDefaultSettings_() {
  var settingsRows = [
    ['systemName', 'ระบบค้นหาเกียรติบัตร'],
    ['enablePreview', 'TRUE'],
    ['enableDownloadAfterEvaluation', 'TRUE'],
    ['adminPassword', 'admin123'],
    ['certificateTemplateSlideId', ''],
    ['certificateOutputFolderId', ''],
    ['certificateStartNumber', '1'],
    ['certificateEndNumber', '999'],
    ['certificateFiscalYear', '2569'],
    ['certificatePrefix', 'เลขที่ สพม.พลอต']
  ];

  settingsRows.forEach(function (item) {
    upsertSettingValue_(item[0], item[1]);
  });
}
