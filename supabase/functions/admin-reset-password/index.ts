import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

function safeUsername(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9._-]/g, '')
}
function temporaryPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(10))
  return 'BP!' + Array.from(bytes).map((b) => alphabet[b % alphabet.length]).join('') + '7'
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const authHeader = req.headers.get('Authorization') || ''
    if (!authHeader.startsWith('Bearer ')) return json({ ok: false, error: '로그인이 필요합니다.' }, 401)

    const url = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } })
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

    const { data: userData, error: userError } = await callerClient.auth.getUser()
    if (userError || !userData.user) return json({ ok: false, error: '로그인 세션을 확인할 수 없습니다.' }, 401)

    const { data: caller, error: callerError } = await admin.from('profiles')
      .select('id,role,status').eq('auth_user_id', userData.user.id).single()
    if (callerError) throw callerError
    if (caller.status !== 'approved' || !['admin','super_admin'].includes(caller.role)) {
      return json({ ok: false, error: '관리자만 비밀번호를 초기화할 수 있습니다.' }, 403)
    }

    const { username = '' } = await req.json()
    const normalized = String(username).trim().toLowerCase()
    const { data: target, error: targetError } = await admin.from('profiles')
      .select('id,username,role,status,auth_user_id,auth_email').ilike('username', normalized).maybeSingle()
    if (targetError) throw targetError
    if (!target) return json({ ok: false, error: '사용자를 찾을 수 없습니다.' }, 404)
    if (target.role === 'super_admin' && caller.role !== 'super_admin') {
      return json({ ok: false, error: '통합관리자 계정은 통합관리자만 초기화할 수 있습니다.' }, 403)
    }

    const password = temporaryPassword()
    const email = target.auth_email || `${safeUsername(target.username)}@users.bpone.app`
    let authUserId = target.auth_user_id as string | null

    if (!authUserId) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { username: target.username, source: 'admin-reset' }
      })
      if (createError) throw createError
      authUserId = created.user.id
    } else {
      const { error: updateError } = await admin.auth.admin.updateUserById(authUserId, { password })
      if (updateError) throw updateError
    }

    const { error: profileError } = await admin.from('profiles').update({
      auth_user_id: authUserId,
      auth_email: email,
      must_change_password: true,
      updated_at: new Date().toISOString()
    }).eq('id', target.id)
    if (profileError) throw profileError

    return json({ ok: true, username: target.username, temporaryPassword: password })
  } catch (error) {
    console.error(error)
    return json({ ok: false, error: error instanceof Error ? error.message : '비밀번호 초기화 실패' }, 500)
  }
})
