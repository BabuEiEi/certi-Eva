var SHEET_NAMES = {
  CERTIFICATES: 'Certificates',
  QUESTIONS: 'Questions',
  RESPONSES: 'Responses',
  SETTINGS: 'Settings'
};

var SHEET_HEADERS = {
  Certificates: ['certNo', 'fullName', 'certUrl', 'previewUrl', 'status'],
  Questions: ['questionId', 'part', 'section', 'category', 'questionText', 'questionType', 'choices', 'required', 'orderNo', 'active'],
  Responses: ['timestamp', 'certNo', 'fullName', 'answer'],
  Settings: ['key', 'value']
};

/**
 * ดึง Spreadsheet ปัจจุบัน (เหมาะกับการ deploy แบบ bound script)
 */
function getSpreadsheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('ไม่พบ Spreadsheet ปัจจุบัน กรุณาเปิดใช้งานแบบ Bound Script');
  }
  return ss;
}

/**
 * ดึงชีตตามชื่อ ถ้าไม่เจอให้แจ้ง error ชัดเจน
 */
function getSheetByNameOrThrow_(sheetName) {
  var sheet = getSpreadsheet_().getSheetByName(sheetName);
  if (!sheet) {
    throw new Error('ไม่พบชีต: ' + sheetName + ' กรุณารัน setupSheets() ก่อน');
  }
  return sheet;
}

/**
 * สร้างชีต (ถ้ายังไม่มี) และตั้งหัวตาราง
 */
function ensureSheetWithHeaders_(sheetName, headers) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  var currentHeaders = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
  var isHeaderEmpty = currentHeaders.every(function (h) {
    return String(h).trim() === '';
  });

  if (isHeaderEmpty) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }

  return sheet;
}

/**
 * อ่านข้อมูลทั้งชีตเป็น array ของ object โดยใช้ row 1 เป็น header
 */
function readSheetAsObjects_(sheetName) {
  var sheet = getSheetByNameOrThrow_(sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();

  if (lastRow < 2 || lastCol < 1) {
    return [];
  }

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) {
    return String(h).trim();
  });

  return values.slice(1).filter(function (row) {
    return row.some(function (cell) {
      return String(cell).trim() !== '';
    });
  }).map(function (row) {
    var obj = {};
    headers.forEach(function (header, idx) {
      obj[header] = row[idx];
    });
    return obj;
  });
}

/**
 * อ่านข้อมูลทั้งชีตพร้อมเลขแถวจริง เพื่อใช้ตอนอัปเดตข้อมูลกลับลงชีต
 */
function readSheetAsObjectsWithRowNumber_(sheetName) {
  var sheet = getSheetByNameOrThrow_(sheetName);
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();

  if (lastRow < 2 || lastCol < 1) {
    return [];
  }

  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) {
    return String(h).trim();
  });

  return values.slice(1).map(function (row, index) {
    var hasValue = row.some(function (cell) {
      return String(cell).trim() !== '';
    });
    if (!hasValue) {
      return null;
    }

    var obj = { __rowNum: index + 2 };
    headers.forEach(function (header, idx) {
      obj[header] = row[idx];
    });
    return obj;
  }).filter(function (item) {
    return item !== null;
  });
}

/**
 * เพิ่มข้อมูล 1 แถวจาก object ตาม header ของชีต
 */
function appendObjectToSheet_(sheetName, payload) {
  var sheet = getSheetByNameOrThrow_(sheetName);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim();
  });

  var row = headers.map(function (header) {
    return payload[header] !== undefined ? payload[header] : '';
  });

  sheet.appendRow(row);
}

/**
 * อัปเดตแถวด้วย key เดียว (เช่น questionId)
 */
function updateRowByKey_(sheetName, keyField, keyValue, updates) {
  var sheet = getSheetByNameOrThrow_(sheetName);
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) {
    return false;
  }

  var headers = data[0].map(function (h) {
    return String(h).trim();
  });
  var keyColIndex = headers.indexOf(keyField);
  if (keyColIndex === -1) {
    throw new Error('ไม่พบ keyField: ' + keyField + ' ในชีต ' + sheetName);
  }

  var updateIndexes = {};
  Object.keys(updates).forEach(function (field) {
    var idx = headers.indexOf(field);
    if (idx !== -1) {
      updateIndexes[field] = idx;
    }
  });

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][keyColIndex]).trim() === String(keyValue).trim()) {
      Object.keys(updateIndexes).forEach(function (field) {
        data[r][updateIndexes[field]] = updates[field];
      });
      sheet.getRange(r + 1, 1, 1, headers.length).setValues([data[r]]);
      return true;
    }
  }

  return false;
}

/**
 * อัปเดตข้อมูลตามเลขแถวจริงในชีต
 */
function updateRowByRowNumber_(sheetName, rowNumber, updates) {
  var sheet = getSheetByNameOrThrow_(sheetName);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(function (h) {
    return String(h).trim();
  });

  if (rowNumber < 2) {
    throw new Error('rowNumber ไม่ถูกต้อง');
  }

  var rowValues = sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0];
  Object.keys(updates).forEach(function (field) {
    var idx = headers.indexOf(field);
    if (idx !== -1) {
      rowValues[idx] = updates[field];
    }
  });

  sheet.getRange(rowNumber, 1, 1, headers.length).setValues([rowValues]);
}

function toBoolean_(value) {
  if (typeof value === 'boolean') {
    return value;
  }
  var normalized = String(value).trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

function toNumber_(value, fallback) {
  var n = Number(value);
  return isNaN(n) ? (fallback || 0) : n;
}

/**
 * แปลงชีต Settings เป็น key-value map
 */
function getSettingsMap_() {
  var rows = readSheetAsObjects_(SHEET_NAMES.SETTINGS);
  var map = {};
  rows.forEach(function (row) {
    if (String(row.key).trim() !== '') {
      map[String(row.key).trim()] = row.value;
    }
  });
  return map;
}

/**
 * เพิ่มหรืออัปเดตค่าในชีต Settings แบบ key/value
 */
function upsertSettingValue_(key, value) {
  var updated = updateRowByKey_(SHEET_NAMES.SETTINGS, 'key', key, {
    value: value
  });

  if (!updated) {
    appendObjectToSheet_(SHEET_NAMES.SETTINGS, {
      key: key,
      value: value
    });
  }
}
