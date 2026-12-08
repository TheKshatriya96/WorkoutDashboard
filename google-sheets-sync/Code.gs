const TAB_CONFIG = {
  Sessions: {
    table: 'workout_sessions',
    order: 'started_at.asc',
    select: 'id,workout_day,started_at,completed_at,status,total_sets,total_reps,notes,updated_at',
    row: (record, email) => [record.id, email, asDate(record.started_at), asDate(record.completed_at), record.status, record.total_sets, record.total_reps, record.notes || '', asDate(record.updated_at)]
  },
  Sets: {
    table: 'set_logs',
    order: 'completed_at.asc',
    select: 'id,session_id,workout_day,exercise_id,exercise_name,set_number,reps,prescribed_rest_seconds,completed_at,updated_at',
    row: (record, email) => [record.id, email, record.session_id, record.workout_day, record.exercise_id, record.exercise_name, record.set_number, record.reps, record.prescribed_rest_seconds, asDate(record.completed_at), asDate(record.updated_at)]
  },
  Weight: {
    table: 'weight_logs',
    order: 'recorded_at.asc',
    select: 'id,recorded_at,weight_kg,note,created_at,updated_at',
    row: (record, email) => [record.id, email, asDate(record.recorded_at), record.weight_kg, record.note || '', asDate(record.created_at), asDate(record.updated_at)]
  }
};

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Workout Sync')
    .addItem('Sync now', 'syncWorkoutProgress')
    .addItem('Install 5-minute trigger', 'installFiveMinuteTrigger')
    .addToUi();
}

function setupWorkoutSync() {
  const properties = PropertiesService.getScriptProperties();
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  properties.setProperty('SPREADSHEET_ID', spreadsheet.getId());
  validateProperties(properties.getProperties());
  installFiveMinuteTrigger();
  syncWorkoutProgress();
}

function installFiveMinuteTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(trigger => trigger.getHandlerFunction() === 'syncWorkoutProgress')
    .forEach(trigger => ScriptApp.deleteTrigger(trigger));

  ScriptApp.newTrigger('syncWorkoutProgress')
    .timeBased()
    .everyMinutes(5)
    .create();
}

function syncWorkoutProgress() {
  const properties = PropertiesService.getScriptProperties().getProperties();
  validateProperties(properties);

  const spreadsheet = SpreadsheetApp.openById(properties.SPREADSHEET_ID);
  const user = findAllowedUser(properties);

  Object.keys(TAB_CONFIG).forEach(tabName => {
    const config = TAB_CONFIG[tabName];
    const records = fetchTable(properties, user.id, config);
    replaceRows(spreadsheet.getSheetByName(tabName), records.map(record => config.row(record, user.email)));
  });

  SpreadsheetApp.flush();
}

function validateProperties(properties) {
  const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'WORKOUT_USER_EMAIL', 'SPREADSHEET_ID'];
  const missing = required.filter(name => !properties[name]);
  if (missing.length) throw new Error(`Missing Script Properties: ${missing.join(', ')}`);
}

function findAllowedUser(properties) {
  const response = supabaseFetch(`${properties.SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1000`, properties);
  const payload = JSON.parse(response.getContentText());
  const expected = properties.WORKOUT_USER_EMAIL.toLowerCase();
  const user = (payload.users || []).find(item => String(item.email || '').toLowerCase() === expected);
  if (!user) throw new Error(`No Supabase user exists for ${properties.WORKOUT_USER_EMAIL}. Sign in to the dashboard once, then run sync again.`);
  return { id: user.id, email: expected };
}

function fetchTable(properties, userId, config) {
  const params = [
    `user_id=eq.${encodeURIComponent(userId)}`,
    `select=${encodeURIComponent(config.select)}`,
    `order=${encodeURIComponent(config.order)}`
  ].join('&');
  const response = supabaseFetch(`${properties.SUPABASE_URL}/rest/v1/${config.table}?${params}`, properties);
  return JSON.parse(response.getContentText());
}

function supabaseFetch(url, properties) {
  const response = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: {
      apikey: properties.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${properties.SUPABASE_SERVICE_ROLE_KEY}`
    },
    muteHttpExceptions: true
  });
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) throw new Error(`Supabase returned ${status}: ${response.getContentText()}`);
  return response;
}

function replaceRows(sheet, rows) {
  if (!sheet) throw new Error('The expected Sessions, Sets or Weight tab is missing.');
  const lastRow = sheet.getLastRow();
  const columns = sheet.getLastColumn();
  if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, columns).clearContent();
  if (rows.length) sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

function asDate(value) {
  return value ? new Date(value) : '';
}
