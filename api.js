/**
 * API: คืนค่า settings ที่เผยแพร่ฝั่งหน้าเว็บได้เท่านั้น
 */
function getSettingsPublic() {
  var settings = getSettingsMap_();
  return {
    systemName: settings.systemName || 'ระบบค้นหาเกียรติบัตร',
    enablePreview: toBoolean_(settings.enablePreview),
    enableDownloadAfterEvaluation: toBoolean_(settings.enableDownloadAfterEvaluation)
  };
}

/**
 * API: ค้นหาเกียรติบัตรจากชื่อ-นามสกุล
 */
function searchCertificate(keyword) {
  var normalizedKeyword = String(keyword || '').trim().toLowerCase();
  if (!normalizedKeyword) {
    return [];
  }

  var rows = readSheetAsObjects_(SHEET_NAMES.CERTIFICATES);
  var responses = readSheetAsObjects_(SHEET_NAMES.RESPONSES);
  var settings = getSettingsMap_();
  var enablePreview = toBoolean_(settings.enablePreview);
  var enableDownload = toBoolean_(settings.enableDownloadAfterEvaluation);

  var submittedCertNos = {};
  responses.forEach(function (r) {
    var certNo = String(r.certNo || '').trim();
    if (certNo) {
      submittedCertNos[certNo] = true;
    }
  });

  return rows.filter(function (row) {
    return String(row.fullName || '').toLowerCase().indexOf(normalizedKeyword) !== -1;
  }).map(function (row) {
    var isActive = String(row.status || '').trim().toLowerCase() === 'active';
    var certNo = String(row.certNo || '').trim();
    var hasEvaluated = !!submittedCertNos[certNo];

    var unlocked = null;
    if (hasEvaluated && isActive) {
      unlocked = {
        previewUrl: enablePreview ? String(row.previewUrl || '') : '',
        certUrl: enableDownload ? String(row.certUrl || '') : '',
        enablePreview: enablePreview,
        enableDownloadAfterEvaluation: enableDownload
      };
    }

    return {
      certNo: row.certNo,
      fullName: row.fullName,
      status: isActive ? 'มีรายชื่อได้รับเกียรติบัตร' : 'ไม่ผ่านเงื่อนไข/ยังไม่เปิดใช้งาน',
      statusCode: row.status,
      canEvaluate: isActive && !hasEvaluated,
      hasEvaluated: hasEvaluated,
      unlocked: unlocked
    };
  });
}

/**
 * API: ดึงคำถามที่ active สำหรับหน้า user
 */
function getQuestions() {
  return readSheetAsObjects_(SHEET_NAMES.QUESTIONS)
    .filter(function (q) { return toBoolean_(q.active); })
    .sort(function (a, b) { return toNumber_(a.orderNo, 0) - toNumber_(b.orderNo, 0); })
    .map(function (q) {
      return {
        questionId: q.questionId,
        part: q.part,
        section: q.section,
        category: q.category,
        questionText: q.questionText,
        questionType: String(q.questionType || '').toLowerCase(),
        choices: normalizeChoices_(q.choices),
        required: toBoolean_(q.required),
        orderNo: toNumber_(q.orderNo, 0)
      };
    });
}

/**
 * API: บันทึกคำตอบแบบประเมิน
 * payload = { certNo, fullName, answers }
 */
function submitEvaluation(payload) {
  if (!payload) {
    throw new Error('ข้อมูลไม่ถูกต้อง');
  }

  var certNo = String(payload.certNo || '').trim();
  var fullName = String(payload.fullName || '').trim();
  var answers = payload.answers || {};

  if (!certNo || !fullName) {
    throw new Error('ไม่พบข้อมูลผู้รับเกียรติบัตร');
  }

  var certRows = readSheetAsObjects_(SHEET_NAMES.CERTIFICATES);
  var cert = certRows.find(function (row) {
    return String(row.certNo).trim() === certNo && String(row.fullName).trim() === fullName;
  });

  if (!cert) {
    throw new Error('ไม่พบข้อมูลเกียรติบัตรในระบบ');
  }

  if (String(cert.status || '').trim().toLowerCase() !== 'active') {
    throw new Error('รายชื่อนี้ยังไม่อยู่ในสถานะที่ดาวน์โหลดเกียรติบัตรได้');
  }

  if (hasSubmittedEvaluation_(certNo)) {
    throw new Error('รายการนี้ได้ส่งแบบประเมินแล้ว (ประเมินได้ครั้งเดียว)');
  }

  var questions = getQuestions();
  var missingRequired = questions.filter(function (q) {
    if (!q.required) {
      return false;
    }
    var value = answers[q.questionId];
    return value === undefined || value === null || String(value).trim() === '';
  });

  if (missingRequired.length > 0) {
    throw new Error('กรุณาตอบคำถามที่มีเครื่องหมาย * ให้ครบถ้วน');
  }

  var answerPayload = {
    submittedAt: new Date().toISOString(),
    answers: answers
  };

  appendObjectToSheet_(SHEET_NAMES.RESPONSES, {
    timestamp: new Date(),
    certNo: certNo,
    fullName: fullName,
    answer: JSON.stringify(answerPayload)
  });

  var settings = getSettingsMap_();
  var enablePreview = toBoolean_(settings.enablePreview);
  var enableDownload = toBoolean_(settings.enableDownloadAfterEvaluation);

  return {
    success: true,
    message: 'บันทึกแบบประเมินสำเร็จ',
    previewUrl: enablePreview ? String(cert.previewUrl || '') : '',
    certUrl: enableDownload ? String(cert.certUrl || '') : '',
    enablePreview: enablePreview,
    enableDownloadAfterEvaluation: enableDownload
  };
}

/**
 * API: ตรวจสอบรหัสผ่านผู้ดูแล (ไม่ส่งรหัสผ่านกลับฝั่ง client)
 */
function adminLogin(password) {
  var settings = getSettingsMap_();
  var adminPassword = String(settings.adminPassword || '');
  return String(password || '') === adminPassword;
}

/**
 * API: สรุปข้อมูล dashboard ฝั่ง admin
 */
function getAdminSummary() {
  var certificates = readSheetAsObjects_(SHEET_NAMES.CERTIFICATES);
  var responses = readSheetAsObjects_(SHEET_NAMES.RESPONSES);
  var questions = readSheetAsObjects_(SHEET_NAMES.QUESTIONS);

  var ratingQuestionIds = questions.filter(function (q) {
    return String(q.questionType || '').toLowerCase() === 'rating';
  }).map(function (q) {
    return String(q.questionId || '').trim();
  });

  var sum = 0;
  var count = 0;

  responses.forEach(function (r) {
    var parsed = safeParseJson_(r.answer);
    var answers = parsed && parsed.answers ? parsed.answers : parsed;
    if (!answers || typeof answers !== 'object') {
      return;
    }

    ratingQuestionIds.forEach(function (qid) {
      var value = answers[qid];
      var n = Number(value);
      if (!isNaN(n)) {
        sum += n;
        count += 1;
      }
    });
  });

  return {
    certificateCount: certificates.length,
    responseCount: responses.length,
    avgRating: count > 0 ? Number((sum / count).toFixed(2)) : 0
  };
}

/**
 * API: ดึงข้อมูลคำตอบทั้งหมด
 */
function getResponses() {
  var rows = readSheetAsObjects_(SHEET_NAMES.RESPONSES);
  return rows.map(function (r) {
    var answerText = r.answer !== undefined && r.answer !== null ? String(r.answer) : '';
    var parsedAnswer = safeParseJson_(answerText);
    return {
      timestamp: formatResponseTimestamp_(r.timestamp, parsedAnswer),
      certNo: r.certNo,
      fullName: r.fullName,
      answer: answerText,
      answerJson: parsedAnswer
    };
  });
}

/**
 * API: ดึงคำถามทั้งหมดสำหรับ admin
 */
function getQuestionsForAdmin() {
  return readSheetAsObjects_(SHEET_NAMES.QUESTIONS)
    .sort(function (a, b) { return toNumber_(a.orderNo, 0) - toNumber_(b.orderNo, 0); })
    .map(function (q) {
      return {
        questionId: q.questionId,
        part: q.part,
        section: q.section,
        category: q.category,
        questionText: q.questionText,
        questionType: String(q.questionType || '').toLowerCase(),
        choices: normalizeChoices_(q.choices),
        required: toBoolean_(q.required),
        orderNo: toNumber_(q.orderNo, 0),
        active: toBoolean_(q.active)
      };
    });
}

/**
 * API: เพิ่มคำถามใหม่
 */
function saveQuestion(payload) {
  validateQuestionPayload_(payload, false);

  var all = readSheetAsObjects_(SHEET_NAMES.QUESTIONS);
  var max = 0;
  all.forEach(function (q) {
    var m = String(q.questionId || '').match(/^Q(\d+)$/i);
    if (m) {
      max = Math.max(max, Number(m[1]));
    }
  });

  var nextId = 'Q' + ('000' + (max + 1)).slice(-3);

  appendObjectToSheet_(SHEET_NAMES.QUESTIONS, {
    questionId: nextId,
    part: payload.part || '',
    section: payload.section || '',
    category: payload.category || '',
    questionText: payload.questionText || '',
    questionType: String(payload.questionType || '').toLowerCase(),
    choices: stringifyChoices_(payload.choices),
    required: !!payload.required,
    orderNo: toNumber_(payload.orderNo, max + 1),
    active: payload.active === undefined ? true : !!payload.active
  });

  return { success: true, questionId: nextId };
}

/**
 * API: แก้ไขคำถาม
 */
function updateQuestion(payload) {
  validateQuestionPayload_(payload, true);

  var questionId = String(payload.questionId || '').trim();
  var updated = updateRowByKey_(SHEET_NAMES.QUESTIONS, 'questionId', questionId, {
    part: payload.part || '',
    section: payload.section || '',
    category: payload.category || '',
    questionText: payload.questionText || '',
    questionType: String(payload.questionType || '').toLowerCase(),
    choices: stringifyChoices_(payload.choices),
    required: !!payload.required,
    orderNo: toNumber_(payload.orderNo, 0),
    active: payload.active === undefined ? true : !!payload.active
  });

  if (!updated) {
    throw new Error('ไม่พบคำถามที่ต้องการแก้ไข');
  }

  return { success: true };
}

/**
 * API: ปิดใช้งานคำถาม (soft delete)
 */
function deleteQuestion(questionId) {
  var id = String(questionId || '').trim();
  if (!id) {
    throw new Error('ไม่พบ questionId');
  }

  var updated = updateRowByKey_(SHEET_NAMES.QUESTIONS, 'questionId', id, {
    active: false
  });

  if (!updated) {
    throw new Error('ไม่พบคำถามที่ต้องการปิดใช้งาน');
  }

  return { success: true };
}

/**
 * API: ดึงค่าตั้งค่าสำหรับแท็บสร้างเกียรติบัตรฝั่ง admin
 */
function getCertificateSettingsAdmin() {
  var settings = getSettingsMap_();
  return {
    templateSlideId: String(settings.certificateTemplateSlideId || ''),
    outputFolderId: String(settings.certificateOutputFolderId || ''),
    startNumber: parseFlexibleInteger_(settings.certificateStartNumber, 1),
    endNumber: parseFlexibleInteger_(settings.certificateEndNumber, 999),
    fiscalYear: thaiToArabicDigits_(String(settings.certificateFiscalYear || '2569')),
    prefix: String(settings.certificatePrefix || 'เลขที่ สพม.พลอต')
  };
}

/**
 * API: ดึงรายการ Certificates สำหรับแท็บสร้างเกียรติบัตรฝั่ง admin
 */
function getCertificatesForAdmin() {
  return readSheetAsObjectsWithRowNumber_(SHEET_NAMES.CERTIFICATES).map(function (row) {
    return {
      rowNum: row.__rowNum,
      certNo: row.certNo,
      fullName: row.fullName,
      status: row.status,
      certUrl: row.certUrl,
      previewUrl: row.previewUrl,
      hasAssets: hasGeneratedCertificateAssets_(row)
    };
  });
}

/**
 * API: บันทึกค่าตั้งค่าสร้างเกียรติบัตรลงชีต Settings
 */
function saveCertificateSettings(payload) {
  if (!payload) {
    throw new Error('ไม่พบข้อมูลการตั้งค่า');
  }

  var normalized = normalizeCertificateSettings_(payload);
  validateCertificateSettings_(normalized);

  upsertSettingValue_('certificateTemplateSlideId', normalized.templateSlideId);
  upsertSettingValue_('certificateOutputFolderId', normalized.outputFolderId);
  upsertSettingValue_('certificateStartNumber', String(normalized.startNumber));
  upsertSettingValue_('certificateEndNumber', String(normalized.endNumber));
  upsertSettingValue_('certificateFiscalYear', normalized.fiscalYear);
  upsertSettingValue_('certificatePrefix', normalized.prefix);

  return {
    success: true,
    settings: getCertificateSettingsAdmin()
  };
}

/**
 * API: เปิดใช้สิทธิ Google Drive ของสคริปต์และตรวจ resource ที่ตั้งค่าไว้
 */
function activateDriveAuthorization(payload) {
  var settings = payload ? normalizeCertificateSettings_(payload) : normalizeCertificateSettings_(getCertificateSettingsAdmin());
  try {
    var rootFolder = DriveApp.getRootFolder();
    var rootName = rootFolder ? rootFolder.getName() : '';
    var access = validateCertificateDriveAccess_(settings);
    return {
      success: true,
      message: 'อนุญาตสิทธิ Google Drive เรียบร้อย' + (rootName ? ' (' + rootName + ')' : '') + '. ' + access.message
    };
  } catch (error) {
    var message = error && error.message ? String(error.message) : String(error);
    throw new Error('ยังไม่สามารถเปิดสิทธิ Google Drive ได้: ' + message);
  }
}

/**
 * API: สร้างเกียรติบัตรตามจำนวนแถวที่ระบุ
 * payload = { rowCount }
 */
function generateCertificates(payload) {
  var settings = normalizeCertificateSettings_(getCertificateSettingsAdmin());
  validateCertificateSettings_(settings);

  var rowCount = payload ? toNumber_(payload.rowCount, 0) : 0;
  if (rowCount < 1) {
    throw new Error('กรุณาระบุจำนวนแถวที่ต้องการสร้างเกียรติบัตร');
  }

  var driveResources = getCertificateDriveResources_(settings);
  var templateFile = driveResources.templateFile;
  var outputFolder = driveResources.outputFolder;
  var rows = readSheetAsObjectsWithRowNumber_(SHEET_NAMES.CERTIFICATES);
  var nextSequence = findNextCertificateSequence_(rows, settings);
  var remainingByNumberRange = settings.endNumber - nextSequence + 1;

  if (remainingByNumberRange <= 0) {
    throw new Error('เลขที่เกียรติบัตรในช่วงที่ตั้งค่าไว้ถูกใช้งานครบแล้ว');
  }

  var candidates = rows.filter(function (row) {
    return isCertificateGenerationCandidate_(row);
  });

  if (!candidates.length) {
    throw new Error('ไม่พบแถวที่พร้อมสร้างเกียรติบัตร');
  }

  if (rowCount > candidates.length) {
    throw new Error('มีแถวที่พร้อมสร้างเกียรติบัตรเพียง ' + candidates.length + ' แถว');
  }

  if (rowCount > remainingByNumberRange) {
    throw new Error('ช่วงเลขที่เกียรติบัตรที่ตั้งค่าไว้เหลือเพียง ' + remainingByNumberRange + ' เลข');
  }

  var generatedItems = [];
  for (var i = 0; i < rowCount; i++) {
    var row = candidates[i];
    var sequenceNo = nextSequence + i;
    generatedItems.push(generateCertificateForRow_(row, settings, templateFile, outputFolder, sequenceNo));
  }

  return {
    success: true,
    count: generatedItems.length,
    items: generatedItems,
    nextSequence: nextSequence + generatedItems.length
  };
}

/**
 * API: สร้างใหม่เฉพาะ 1 รายการจากแถวในตาราง Certificates
 */
function regenerateCertificate(payload) {
  if (!payload || !payload.rowNum) {
    throw new Error('ไม่พบข้อมูลแถวที่ต้องการสร้างใหม่');
  }

  var settings = normalizeCertificateSettings_(getCertificateSettingsAdmin());
  validateCertificateSettings_(settings);

  var driveResources = getCertificateDriveResources_(settings);
  var templateFile = driveResources.templateFile;
  var outputFolder = driveResources.outputFolder;
  var rows = readSheetAsObjectsWithRowNumber_(SHEET_NAMES.CERTIFICATES);
  var target = rows.find(function (row) {
    return Number(row.__rowNum) === Number(payload.rowNum);
  });

  if (!target) {
    throw new Error('ไม่พบรายการเกียรติบัตรที่ต้องการสร้างใหม่');
  }
  if (String(target.fullName || '').trim() === '') {
    throw new Error('รายการนี้ยังไม่มีชื่อผู้รับเกียรติบัตร');
  }
  if (String(target.status || '').trim().toLowerCase() !== 'active') {
    throw new Error('สร้างเกียรติบัตรได้เฉพาะรายการที่มีสถานะ active');
  }

  var existingCertNo = String(target.certNo || '').trim();
  var hasValidExisting = hasValidAssignedCertNo_(existingCertNo, settings);
  var sequenceNo = hasValidExisting ? null : findNextCertificateSequence_(rows, settings);
  return generateCertificateForRow_(target, settings, templateFile, outputFolder, sequenceNo);
}

function validateQuestionPayload_(payload, isUpdate) {
  if (!payload) {
    throw new Error('payload ไม่ถูกต้อง');
  }

  if (isUpdate && !String(payload.questionId || '').trim()) {
    throw new Error('ต้องระบุ questionId');
  }

  var qType = String(payload.questionType || '').toLowerCase();
  var validTypes = ['radio', 'rating', 'textarea'];
  if (validTypes.indexOf(qType) === -1) {
    throw new Error('questionType ต้องเป็น radio, rating หรือ textarea');
  }

  if (!String(payload.questionText || '').trim()) {
    throw new Error('กรุณาระบุข้อความคำถาม');
  }
}

function normalizeCertificateSettings_(payload) {
  return {
    templateSlideId: extractDriveId_(payload.templateSlideId),
    outputFolderId: extractDriveId_(payload.outputFolderId),
    startNumber: parseFlexibleInteger_(payload.startNumber, 1),
    endNumber: parseFlexibleInteger_(payload.endNumber, 999),
    fiscalYear: thaiToArabicDigits_(String(payload.fiscalYear || '').trim() || '2569'),
    prefix: String(payload.prefix || '').trim() || 'เลขที่ สพม.พลอต'
  };
}

function validateCertificateSettings_(settings) {
  if (!settings.templateSlideId) {
    throw new Error('กรุณาระบุ Template Slide ID');
  }
  if (!settings.outputFolderId) {
    throw new Error('กรุณาระบุ Folder ID');
  }
  if (settings.startNumber < 1) {
    throw new Error('หมายเลขเกียรติบัตรเริ่มต้นต้องมากกว่า 0');
  }
  if (settings.endNumber < settings.startNumber) {
    throw new Error('หมายเลขเกียรติบัตรสิ้นสุดต้องมากกว่าหรือเท่ากับหมายเลขเริ่มต้น');
  }
  if (!settings.fiscalYear) {
    throw new Error('กรุณาระบุปีงบประมาณ/ปีการศึกษา');
  }
}

function getCertificateDriveResources_(settings) {
  var access = validateCertificateDriveAccess_(settings);
  if (!access.success) {
    throw new Error(access.message);
  }
  try {
    return {
      templateFile: DriveApp.getFileById(settings.templateSlideId),
      outputFolder: DriveApp.getFolderById(settings.outputFolderId)
    };
  } catch (error) {
    var message = error && error.message ? String(error.message) : String(error);
    if (message.indexOf('DriveApp') !== -1 || message.indexOf('permission') !== -1 || message.indexOf('สิทธิ') !== -1) {
      throw new Error('สคริปต์ยังไม่ได้รับสิทธิใช้งาน Google Drive หรือเข้าถึงไฟล์/โฟลเดอร์ที่ตั้งค่าไว้ไม่ได้ กรุณาตรวจ Template Slide ID และ Folder ID จากนั้นรัน Activate Drive Permission อีกครั้ง');
    }
    throw error;
  }
}

function validateCertificateDriveAccess_(settings) {
  var problems = [];
  var templateFile = null;
  var outputFolder = null;

  if (!settings.templateSlideId) {
    problems.push('Template Slide ID ว่าง');
  } else {
    try {
      templateFile = DriveApp.getFileById(settings.templateSlideId);
      templateFile.getName();
    } catch (error) {
      problems.push('เข้าถึงเทมเพลตไม่ได้: ' + extractDriveErrorMessage_(error));
    }
  }

  if (!settings.outputFolderId) {
    problems.push('Folder ID ว่าง');
  } else {
    try {
      outputFolder = DriveApp.getFolderById(settings.outputFolderId);
      outputFolder.getName();
    } catch (error) {
      problems.push('เข้าถึงโฟลเดอร์ปลายทางไม่ได้: ' + extractDriveErrorMessage_(error));
    }
  }

  if (!problems.length && templateFile && outputFolder) {
    var probeName = '__certi_eva_probe__' + Date.now();
    var probeFile = null;
    var probeCopy = null;
    try {
      probeCopy = templateFile.makeCopy(probeName + '.gslides', outputFolder);
      probeCopy.setTrashed(true);
    } catch (copyError) {
      problems.push('คัดลอกเทมเพลตไปยังโฟลเดอร์ปลายทางไม่ได้: ' + extractDriveErrorMessage_(copyError));
    }

    try {
      probeFile = outputFolder.createFile(probeName + '.txt', 'probe', MimeType.PLAIN_TEXT);
      probeFile.setTrashed(true);
    } catch (writeError) {
      problems.push('สร้างไฟล์ในโฟลเดอร์ปลายทางไม่ได้: ' + extractDriveErrorMessage_(writeError));
    }
  }

  if (problems.length) {
    return { success: false, message: problems.join(' | ') };
  }

  return {
    success: true,
    message: 'ตรวจสอบสิทธิ Drive และ resource ที่ตั้งค่าไว้เรียบร้อย'
  };
}

function extractDriveErrorMessage_(error) {
  return error && error.message ? String(error.message) : String(error);
}

function isCertificateGenerationCandidate_(row) {
  var isActive = String(row.status || '').trim().toLowerCase() === 'active';
  var hasName = String(row.fullName || '').trim() !== '';
  var hasAssets = hasGeneratedCertificateAssets_(row);
  return isActive && hasName && !hasAssets;
}

function hasGeneratedCertificateAssets_(row) {
  return String(row.certUrl || '').trim() !== '' || String(row.previewUrl || '').trim() !== '';
}

function hasValidAssignedCertNo_(certNo, settings) {
  var raw = String(certNo || '').trim();
  if (!raw || raw === '-') {
    return false;
  }
  return parseSequenceFromCertNo_(raw, settings.prefix, settings.fiscalYear) !== null;
}

function generateCertificateForRow_(row, settings, templateFile, outputFolder, sequenceNo) {
  var existingCertNo = String(row.certNo || '').trim();
  var certNo = hasValidAssignedCertNo_(existingCertNo, settings)
    ? existingCertNo
    : formatCertificateNumber_(settings.prefix, sequenceNo, settings.fiscalYear, settings.endNumber);
  var fileBaseName = sanitizeFileName_(certNo + ' ' + String(row.fullName || '').trim());

  // ใช้ makeCopy(name) แล้ว moveTo(folder) เพื่อหลีกเลี่ยงปัญหา parent.mimeType
  var slideCopy = templateFile.makeCopy(fileBaseName);
  slideCopy.moveTo(outputFolder);
  slideCopy.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var presentation = SlidesApp.openById(slideCopy.getId());
  presentation.replaceAllText('{{FULL_NAME}}', String(row.fullName || '').trim());
  presentation.replaceAllText('{{CERT_NO}}', certNo);
  presentation.saveAndClose();

  var pdfBlob = slideCopy.getBlob().getAs(MimeType.PDF).setName(fileBaseName + '.pdf');
  var pdfFile = outputFolder.createFile(pdfBlob);
  pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var previewUrl = slideCopy.getUrl();
  var certUrl = buildCertificateDownloadUrl_(pdfFile.getId());

  updateRowByRowNumber_(SHEET_NAMES.CERTIFICATES, row.__rowNum, {
    certNo: certNo,
    previewUrl: previewUrl,
    certUrl: certUrl
  });

  return {
    certNo: certNo,
    fullName: row.fullName,
    previewUrl: previewUrl,
    certUrl: certUrl,
    rowNum: row.__rowNum
  };
}

function findNextCertificateSequence_(rows, settings) {
  var maxUsed = settings.startNumber - 1;
  rows.forEach(function (row) {
    var seq = parseSequenceFromCertNo_(row.certNo, settings.prefix, settings.fiscalYear);
    if (seq !== null) {
      maxUsed = Math.max(maxUsed, seq);
    }
  });
  return maxUsed + 1;
}

function parseSequenceFromCertNo_(certNo, prefix, fiscalYear) {
  var text = String(certNo || '').trim();
  if (!text) {
    return null;
  }

  var arabic = thaiToArabicDigits_(text);
  var escapedPrefix = escapeRegExp_(String(prefix || '').trim());
  var escapedYear = escapeRegExp_(thaiToArabicDigits_(String(fiscalYear || '').trim()));
  var regex = new RegExp('^' + escapedPrefix + '\\s+(\\d+)\\/' + escapedYear + '$');
  var match = arabic.match(regex);
  if (!match) {
    return null;
  }
  return Number(match[1]);
}

function parseFlexibleInteger_(value, fallback) {
  var normalized = thaiToArabicDigits_(String(value === undefined || value === null ? '' : value).trim());
  if (!normalized) {
    return fallback || 0;
  }
  var parsed = Number(normalized);
  return isNaN(parsed) ? (fallback || 0) : parsed;
}

function extractDriveId_(input) {
  var text = String(input || '').trim();
  if (!text) {
    return '';
  }

  var fileMatch = text.match(/[-\w]{25,}/);
  return fileMatch ? fileMatch[0] : text;
}

function thaiToArabicDigits_(text) {
  var map = {
    '๐': '0', '๑': '1', '๒': '2', '๓': '3', '๔': '4',
    '๕': '5', '๖': '6', '๗': '7', '๘': '8', '๙': '9'
  };
  return String(text || '').replace(/[๐-๙]/g, function (digit) {
    return map[digit] || digit;
  });
}

function escapeRegExp_(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatCertificateNumber_(prefix, numberValue, fiscalYear, endNumber) {
  var width = Math.max(3, String(Math.max(numberValue, endNumber)).length);
  var numberText = padNumber_(numberValue, width);
  return prefix + ' ' + toThaiNumerals_(numberText) + '/' + toThaiNumerals_(String(fiscalYear));
}

function padNumber_(value, width) {
  return String(value).padStart(width, '0');
}

function toThaiNumerals_(text) {
  var thaiDigits = ['๐', '๑', '๒', '๓', '๔', '๕', '๖', '๗', '๘', '๙'];
  return String(text).replace(/\d/g, function (digit) {
    return thaiDigits[Number(digit)];
  });
}

function sanitizeFileName_(text) {
  return String(text || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function buildCertificateDownloadUrl_(fileId) {
  return 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(fileId);
}

function normalizeChoices_(rawChoices) {
  if (rawChoices === null || rawChoices === undefined || rawChoices === '') {
    return [];
  }

  if (Array.isArray(rawChoices)) {
    return rawChoices;
  }

  if (typeof rawChoices === 'object') {
    return rawChoices;
  }

  var text = String(rawChoices).trim();
  if (!text) {
    return [];
  }

  var parsed = safeParseJson_(text);
  if (parsed !== null) {
    return parsed;
  }

  var splitBy = text.indexOf('|') !== -1 ? '|' : ',';
  return text.split(splitBy).map(function (item) {
    return String(item).trim();
  }).filter(function (item) {
    return item !== '';
  });
}

function stringifyChoices_(choices) {
  if (choices === undefined || choices === null || choices === '') {
    return '';
  }

  if (typeof choices === 'string') {
    var trimmed = choices.trim();
    if (!trimmed) {
      return '';
    }

    var parsed = safeParseJson_(trimmed);
    if (parsed !== null) {
      return JSON.stringify(parsed);
    }

    var arr = trimmed.split(',').map(function (item) {
      return String(item).trim();
    }).filter(function (item) {
      return item !== '';
    });
    return JSON.stringify(arr);
  }

  return JSON.stringify(choices);
}

function safeParseJson_(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    return null;
  }
}

function formatResponseTimestamp_(timestampValue, parsedAnswer) {
  var tz = Session.getScriptTimeZone() || 'Asia/Bangkok';

  if (timestampValue instanceof Date && !isNaN(timestampValue.getTime())) {
    return Utilities.formatDate(timestampValue, tz, 'yyyy-MM-dd HH:mm:ss');
  }

  var asDate = new Date(timestampValue);
  if (!isNaN(asDate.getTime())) {
    return Utilities.formatDate(asDate, tz, 'yyyy-MM-dd HH:mm:ss');
  }

  if (parsedAnswer && parsedAnswer.submittedAt) {
    var submitted = new Date(parsedAnswer.submittedAt);
    if (!isNaN(submitted.getTime())) {
      return Utilities.formatDate(submitted, tz, 'yyyy-MM-dd HH:mm:ss');
    }
  }

  return String(timestampValue || '');
}

/**
 * ตรวจว่ามีการส่งแบบประเมินไปแล้วหรือยัง โดยยึดตาม certNo
 */
function hasSubmittedEvaluation_(certNo) {
  var target = String(certNo || '').trim();
  if (!target) {
    return false;
  }

  var responses = readSheetAsObjects_(SHEET_NAMES.RESPONSES);
  return responses.some(function (r) {
    return String(r.certNo || '').trim() === target;
  });
}
