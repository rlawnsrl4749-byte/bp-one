const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  })

function extractOutputText(data: any): string {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) return data.output_text
  const parts: string[] = []
  for (const item of data?.output || []) {
    for (const content of item?.content || []) {
      if (content?.type === 'output_text' && typeof content?.text === 'string') parts.push(content.text)
    }
  }
  return parts.join('\n').trim()
}

function normalizeModel(value: unknown): string {
  const model = String(value || '').trim()
  const allowed = new Set(['gpt-5-mini', 'gpt-5', 'gpt-4.1-mini', 'gpt-4.1'])
  return allowed.has(model) ? model : 'gpt-5-mini'
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    const apiKey = Deno.env.get('OPENAI_API_KEY')
    if (!apiKey) return json({ ok: false, error: 'Supabase Secret에 OPENAI_API_KEY가 등록되지 않았습니다.' }, 500)

    const auth = req.headers.get('Authorization') || ''
    if (!auth.startsWith('Bearer ')) return json({ ok: false, error: '로그인이 필요합니다.' }, 401)

    const body = await req.json()
    const text = String(body?.text || '').trim()
    const images = Array.isArray(body?.images) ? body.images.slice(0, 3) : []
    if (!text && !images.length) return json({ ok: false, error: '분석할 메시지 또는 이미지가 없습니다.' }, 400)

    const model = normalizeModel(body?.model)
    const prompt = String(body?.prompt || '').trim()
    if (!prompt) return json({ ok: false, error: 'AI 발주 프롬프트가 비어 있습니다.' }, 400)

    const date = String(body?.date || '')
    const channels = Array.isArray(body?.channels) ? body.channels : []
    const items = Array.isArray(body?.items) ? body.items : []
    const channelDefs = Array.isArray(body?.channelDefs) ? body.channelDefs : []
    const itemDefs = Array.isArray(body?.itemDefs) ? body.itemDefs : []

    const contextText = [
      `시스템 기준일: ${date}`,
      `허용 매출처명: ${JSON.stringify(channels)}`,
      `허용 품목명: ${JSON.stringify(items)}`,
      `매출처 코드 정의: ${JSON.stringify(channelDefs)}`,
      `품목 코드 정의: ${JSON.stringify(itemDefs)}`,
      '',
      '사용자 발주 메시지:',
      text || '(텍스트 없음, 첨부 이미지만 분석)',
    ].join('\n')

    const content: any[] = [{ type: 'input_text', text: contextText }]
    for (const image of images) {
      const dataUrl = String(image?.dataUrl || '')
      if (/^data:image\/(png|jpe?g|webp);base64,/i.test(dataUrl)) {
        content.push({ type: 'input_image', image_url: dataUrl, detail: 'high' })
      }
    }

    const schema = {
      type: 'object',
      additionalProperties: false,
      properties: {
        date: { type: 'string' },
        entries: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              date: { type: 'string' },
              channel: { type: 'string' },
              channelCode: { type: 'string' },
              item: { type: 'string' },
              itemCode: { type: 'string' },
              qty: { type: 'number' },
              unit: { type: 'string', enum: ['PLT', 'BOX', 'EA'] },
              matched: { type: 'boolean' },
              raw: { type: 'string' },
            },
            required: ['date', 'channel', 'channelCode', 'item', 'itemCode', 'qty', 'unit', 'matched', 'raw'],
          },
        },
        unmatched: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              raw: { type: 'string' },
              reason: { type: 'string' },
            },
            required: ['raw', 'reason'],
          },
        },
      },
      required: ['date', 'entries', 'unmatched'],
    }

    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        instructions: prompt,
        input: [{ role: 'user', content }],
        text: {
          format: {
            type: 'json_schema',
            name: 'bpone_order_message',
            description: 'BP ONE 발주 메시지를 출고입력용 구조로 변환',
            strict: true,
            schema,
          },
        },
        max_output_tokens: 10000,
      }),
    })

    const responseData = await response.json()
    if (!response.ok) {
      console.error('OpenAI error', response.status, responseData)
      const message = responseData?.error?.message || `OpenAI API 오류 (${response.status})`
      return json({ ok: false, error: message }, response.status >= 500 ? 502 : 400)
    }

    const outputText = extractOutputText(responseData)
    if (!outputText) return json({ ok: false, error: 'OpenAI가 분석 결과를 반환하지 않았습니다.' }, 502)

    let parsed: any
    try {
      parsed = JSON.parse(outputText)
    } catch {
      console.error('Invalid JSON output', outputText)
      return json({ ok: false, error: 'AI 분석 결과 JSON을 해석하지 못했습니다.' }, 502)
    }

    return json({
      ok: true,
      date: parsed.date || date,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      unmatched: Array.isArray(parsed.unmatched) ? parsed.unmatched : [],
      model,
      responseId: responseData?.id || '',
    })
  } catch (error) {
    console.error(error)
    return json({ ok: false, error: error instanceof Error ? error.message : 'AI 분석 서버 오류' }, 500)
  }
})
