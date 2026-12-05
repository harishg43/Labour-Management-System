import { supabase } from '../lib/supabase';
import { getFunctionError } from '../utils/supabaseErrors';

function assertClient() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your .env file.'
    );
  }
}

/* ==========================================================================
   PROFILES & AUTH SETTINGS
   ========================================================================== */

export async function fetchMyProfile(userId) {
  assertClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return data;
  const { data: estate, error: estateError } = await supabase
    .from('estates')
    .select('name')
    .eq('id', data.owner_id)
    .maybeSingle();
  if (estateError) throw estateError;
  return { ...data, estate_name: estate?.name || data.plantation_name };
}

export async function updateMyProfile(userId, updates) {
  assertClient();
  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchOwnerMembers(ownerId) {
  assertClient();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, mobile_number, role, is_active, permissions, created_at')
    .eq('owner_id', ownerId)
    .in('role', ['manager', 'user'])
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchOwnerActivity() {
  assertClient();
  const { data, error } = await supabase
    .from('activity_logs')
    .select('id, actor_name, actor_role, action, module, record_id, created_at')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data || [];
}

export async function manageEstateMember(payload) {
  assertClient();
  const { data, error } = await supabase.functions.invoke('manage-member', {
    body: payload,
  });
  if (error) throw await getFunctionError(error);
  return data;
}

export async function checkDatabaseHealth() {
  assertClient();
  const tables = [
    'profiles',
    'labourers',
    'lands',
    'work_categories',
    'attendance',
    'salary_payments',
    'labour_advances',
  ];
  const results = {};
  for (const table of tables) {
    const { error } = await supabase.from(table).select('*', { head: true, count: 'exact' });
    results[table] = error ? { ok: false, error: error.message } : { ok: true };
  }
  return results;
}

/* ==========================================================================
   LABOURERS CRUD
   ========================================================================== */

export async function fetchLabourers() {
  assertClient();
  const { data, error } = await supabase
    .from('labourers')
    .select('*')
    .order('labour_code', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function fetchLabourerById(id) {
  assertClient();
  const { data, error } = await supabase
    .from('labourers')
    .select('*')
    .eq('id', id)
    .single();
  if (error) throw error;
  return data;
}

export async function createLabourer(payload) {
  assertClient();
  const insertData = {
    name: payload.name.trim(),
    mobile: (payload.mobile || '').trim(),
    labour_type: payload.labour_type,
    daily_salary: Number(payload.daily_salary),
    status: 'Active',
    labour_code: payload.labour_code ? payload.labour_code.trim() : '',
  };
  const { data, error } = await supabase
    .from('labourers')
    .insert(insertData)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateLabourer(id, payload) {
  assertClient();
  const { data, error } = await supabase
    .from('labourers')
    .update({
      name: payload.name.trim(),
      mobile: (payload.mobile || '').trim(),
      labour_type: payload.labour_type,
      daily_salary: Number(payload.daily_salary),
      ...(payload.status ? { status: payload.status } : {}),
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteLabourer(id) {
  assertClient();
  const { error } = await supabase.from('labourers').delete().eq('id', id);
  if (error) throw error;
}

/* ==========================================================================
   LAND CRUD
   ========================================================================== */

export async function fetchLands() {
  assertClient();
  const { data, error } = await supabase.from('lands').select('*').order('name');
  if (error) throw error;
  return data || [];
}

export async function createLand(payload) {
  assertClient();
  const { data, error } = await supabase
    .from('lands')
    .insert({
      name: payload.name.trim(),
      location: (payload.location || '').trim(),
      area: payload.area === '' || payload.area == null ? null : Number(payload.area),
      notes: (payload.notes || '').trim(),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateLand(id, payload) {
  assertClient();
  const { data, error } = await supabase
    .from('lands')
    .update({
      name: payload.name.trim(),
      location: (payload.location || '').trim(),
      area: payload.area === '' || payload.area == null ? null : Number(payload.area),
      notes: (payload.notes || '').trim(),
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteLand(id) {
  assertClient();
  const { error } = await supabase.from('lands').delete().eq('id', id);
  if (error) throw error;
}

/* ==========================================================================
   WORK CATEGORIES CRUD
   ========================================================================== */

export async function fetchWorkCategories() {
  assertClient();
  const { data, error } = await supabase
    .from('work_categories')
    .select('*')
    .order('is_default', { ascending: false })
    .order('name', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function createWorkCategory(payload) {
  assertClient();
  const { data, error } = await supabase
    .from('work_categories')
    .insert({
      name: payload.name.trim(),
      description: (payload.description || '').trim(),
      is_default: false,
      is_active: payload.is_active !== false,
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateWorkCategory(id, payload) {
  assertClient();
  const { data, error } = await supabase
    .from('work_categories')
    .update({
      name: payload.name.trim(),
      description: (payload.description || '').trim(),
      is_active: payload.is_active,
    })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteWorkCategory(id) {
  assertClient();
  const { error } = await supabase.from('work_categories').delete().eq('id', id);
  if (error) throw error;
}

/* ==========================================================================
   ATTENDANCE CRUD
   ========================================================================== */

export async function fetchAttendanceByDate(dateISO) {
  assertClient();
  const { data, error } = await supabase
    .from('attendance')
    .select('*, labourers(id, labour_code, name, mobile, daily_salary, status), lands(id, name, location)')
    .eq('attendance_date', dateISO)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchAttendanceNameSuggestions() {
  assertClient();
  const { data, error } = await supabase
    .from('attendance')
    .select('labourer_name, land_name')
    .order('attendance_date', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchAttendanceInRange(startDateISO, endDateISO) {
  assertClient();
  const { data, error } = await supabase
    .from('attendance')
    .select('*, labourers(id, labour_code, name, mobile, daily_salary, status), lands(id, name, location)')
    .gte('attendance_date', startDateISO)
    .lte('attendance_date', endDateISO)
    .order('attendance_date', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function fetchAllAttendance() {
  assertClient();
  const { data, error } = await supabase
    .from('attendance')
    .select('*, labourers(id, labour_code, name, mobile, status), lands(id, name, location)')
    .order('attendance_date', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchAttendanceForLabourer(labourerId) {
  assertClient();
  const { data, error } = await supabase
    .from('attendance')
    .select('*')
    .eq('labourer_id', labourerId)
    .order('attendance_date', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createAttendanceRecords(records) {
  assertClient();
  const rows = records.map((r) => ({
    labourer_id: r.labourer_id || null,
    labourer_name: (r.labourer_name || '').trim(),
    land_id: r.land_id || null,
    land_name: (r.land_name || '').trim(),
    attendance_date: r.attendance_date,
    status: r.status,
    work_category_id: r.work_category_id || null,
    work_performed: r.work_performed,
    daily_salary_snapshot: Number(r.daily_salary_snapshot),
    notes: (r.notes || '').trim(),
  }));

  const { data, error } = await supabase.from('attendance').insert(rows).select();
  if (error) {
    if (error.code === '23505') {
      throw new Error(
        'Could not save attendance because a record conflicts with an existing database constraint.'
      );
    }
    throw error;
  }
  return data || [];
}

export async function updateAttendanceRecord(id, payload) {
  assertClient();
  const { data, error } = await supabase
    .from('attendance')
    .update({
      status: payload.status,
      labourer_id: payload.labourer_id || null,
      labourer_name: (payload.labourer_name || '').trim(),
      land_id: payload.land_id || null,
      land_name: (payload.land_name || '').trim(),
      attendance_date: payload.attendance_date,
      work_category_id: payload.work_category_id || null,
      work_performed: payload.work_performed,
      daily_salary_snapshot: Number(payload.daily_salary_snapshot),
      notes: (payload.notes || '').trim(),
    })
    .eq('id', id)
    .select('*, labourers(id, labour_code, name, mobile, daily_salary, status), lands(id, name, location)')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAttendanceRecord(id) {
  assertClient();
  const { error } = await supabase.from('attendance').delete().eq('id', id);
  if (error) throw error;
}

/* ==========================================================================
   SALARY PAYMENTS CRUD
   ========================================================================== */

export async function fetchSalaryPayments(labourerId = null) {
  assertClient();
  let query = supabase
    .from('salary_payments')
    .select('*, labourers(id, labour_code, name, mobile)')
    .order('payment_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (labourerId) {
    query = query.eq('labourer_id', labourerId);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function createSalaryPayment(payload) {
  assertClient();
  const { data, error } = await supabase
    .from('salary_payments')
    .insert({
      labourer_id: payload.labourer_id || null,
      labourer_name: (payload.labourer_name || '').trim(),
      amount: Number(payload.amount),
      payment_date: payload.payment_date,
      payment_method: payload.payment_method,
      payment_done_by: payload.payment_done_by || null,
      other_person_name: payload.other_person_name || null,
      screenshot_path: payload.screenshot_path || null,
      week_start: payload.week_start || null,
      week_end: payload.week_end || null,
      notes: (payload.notes || '').trim(),
    })
    .select('*, labourers(id, labour_code, name, mobile)')
    .single();
  if (error) throw error;
  return data;
}

export async function updateSalaryPayment(id, payload) {
  assertClient();
  const { data, error } = await supabase
    .from('salary_payments')
    .update({
      labourer_id: payload.labourer_id || null,
      labourer_name: (payload.labourer_name || '').trim(),
      amount: Number(payload.amount),
      payment_date: payload.payment_date,
      payment_method: payload.payment_method,
      payment_done_by: payload.payment_done_by || null,
      other_person_name: payload.other_person_name || null,
      screenshot_path: payload.screenshot_path || null,
      week_start: payload.week_start || null,
      week_end: payload.week_end || null,
      notes: (payload.notes || '').trim(),
    })
    .eq('id', id)
    .select('*, labourers(id, labour_code, name, mobile)')
    .single();
  if (error) throw error;
  return data;
}

const PAYMENT_SCREENSHOT_BUCKET = 'salary-payment-screenshots';
const PAYMENT_SCREENSHOT_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export async function uploadSalaryPaymentScreenshot(file) {
  assertClient();
  const extension = PAYMENT_SCREENSHOT_TYPES[file?.type];
  if (!extension) {
    throw new Error('Choose a PNG, JPG, JPEG, or WEBP payment screenshot.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('The payment screenshot must be 5 MB or smaller.');
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!userData?.user) {
    throw new Error('Sign in as an administrator to upload payment screenshots.');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('owner_id, is_active')
    .eq('id', userData.user.id)
    .single();
  if (profileError) throw profileError;
  if (!profile.owner_id || !profile.is_active) {
    throw new Error('An active estate membership is required to upload a payment screenshot.');
  }

  const path = `${profile.owner_id}/${userData.user.id}/${crypto.randomUUID()}.${extension}`;
  const { data, error } = await supabase.storage
    .from(PAYMENT_SCREENSHOT_BUCKET)
    .upload(path, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: false,
    });
  if (error) throw error;
  return data.path;
}

export async function createSalaryPaymentScreenshotUrl(path) {
  assertClient();
  if (!path) throw new Error('No payment screenshot is available.');

  const { data, error } = await supabase.storage
    .from(PAYMENT_SCREENSHOT_BUCKET)
    .createSignedUrl(path, 600);
  if (error) throw error;
  return data.signedUrl;
}

export async function removeSalaryPaymentScreenshot(path) {
  assertClient();
  if (!path) return;

  const { error } = await supabase.storage
    .from(PAYMENT_SCREENSHOT_BUCKET)
    .remove([path]);
  if (error) throw error;
}

export async function deleteSalaryPayment(id) {
  assertClient();
  const { error } = await supabase.from('salary_payments').delete().eq('id', id);
  if (error) throw error;
}

/* ==========================================================================
   LABOUR ADVANCES CRUD
   ========================================================================== */

export async function fetchLabourAdvances(labourerId = null) {
  assertClient();
  let query = supabase
    .from('labour_advances')
    .select('*, labourers(id, labour_code, name, mobile)')
    .order('advance_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (labourerId) {
    query = query.eq('labourer_id', labourerId);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function createLabourAdvance(payload) {
  assertClient();
  const { data, error } = await supabase
    .from('labour_advances')
    .insert({
      labourer_id: payload.labourer_id,
      labourer_name: (payload.labourer_name || '').trim(),
      amount: Number(payload.amount),
      advance_date: payload.advance_date,
      land_id: payload.land_id || null,
      land_name: (payload.land_name || '').trim(),
      payment_method: payload.payment_method,
      notes: (payload.notes || '').trim(),
    })
    .select('*, labourers(id, labour_code, name, mobile)')
    .single();
  if (error) throw error;
  return data;
}

export async function updateLabourAdvance(id, payload) {
  assertClient();
  const { data, error } = await supabase
    .from('labour_advances')
    .update({
      labourer_id: payload.labourer_id,
      labourer_name: (payload.labourer_name || '').trim(),
      amount: Number(payload.amount),
      advance_date: payload.advance_date,
      land_id: payload.land_id || null,
      land_name: (payload.land_name || '').trim(),
      payment_method: payload.payment_method,
      notes: (payload.notes || '').trim(),
    })
    .eq('id', id)
    .select('*, labourers(id, labour_code, name, mobile)')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteLabourAdvance(id) {
  assertClient();
  const { error } = await supabase.from('labour_advances').delete().eq('id', id);
  if (error) throw error;
}
