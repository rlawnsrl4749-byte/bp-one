import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from '../_shared/cors.ts'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

const hex = (bytes: Uint8Array) => Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')
async function legacyHash(password: string, salt: string) {
  const input = new TextEncoder().encode(`${password}:${salt}`)
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', input)))
}
function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
function safeUsername(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9._-]/g, '')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  try {
    const { username = '', password = '' } = await req.json()
    const normalized = String(username).trim().toLowerCase()
    if (!normalized || !password) return json({ ok: false, error: '아이디와 비밀번호를 입력해주세요.' }, 400)

    const url = Deno.env.get('SUPABASE_URL')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

    const { data: profile, error } = await admin.from('profiles')
      .select('id,username,status,auth_user_id,auth_email,legacy_password_hash,legacy_salt')
      .ilike('username', normalized).maybeSingle()
    if (error) throw error
    if (!profile || profile.status !== 'approved') return json({ ok: false, error: '아이디 또는 비밀번호가 올바르지 않습니다.' }, 401)

    const calculated = await legacyHash(String(password), String(profile.legacy_salt || ''))
    if (!profile.legacy_password_hash || !constantTimeEqual(calculated, String(profile.legacy_password_hash))) {
      return json({ ok: false, error: '아이디 또는 비밀번호가 올바르지 않습니다.' }, 401)
    }

    let authUserId = profile.auth_user_id as string | null
    let email = profile.auth_email || `${safeUsername(profile.username)}@users.bpone.app`
    if (!authUserId) {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email, password: String(password), email_confirm: true,
        user_metadata: { username: profile.username, source: 'legacy-migration' }
      })
      if (createError) throw createError
      authUserId = created.user.id
    } else {
      const { error: updateError } = await admin.auth.admin.updateUserById(authUserId, { password: String(password) })
      if (updateError) throw updateError
    }

    const { error: profileError } = await admin.from('profiles').update({
      auth_user_id: authUserId,
      auth_email: email,
      must_change_password: false,
      updated_at: new Date().toISOString()
    }).eq('id', profile.id)
    if (profileError) throw profileError

    return json({ ok: true, email })
  } catch (error) {
    console.error(error)
    return json({ ok: false, error: error instanceof Error ? error.message : '계정 전환 실패' }, 500)
  }
})
