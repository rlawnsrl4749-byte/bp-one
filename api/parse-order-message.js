const SUPABASE_URL = 'https://tewdeotayinwvucyuddu.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_wKczBIpkagtSWGwHqlqQJg_9td1tPfm';

function send(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function outputText(data) {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  const parts = [];
  for (const item of data?.output || []) {
    for (const content of item?.content || []) {
      if (content?.type === 'output_text' && typeof content?.text === 'string') {
        parts.push(content.text);
      }
    }
  }
  return parts.join('\n').trim();
}

function allowedModel(value) {
  const requested = String(value || '').trim();
  const allowed = new Set(['gpt-5-mini', 'gpt-5', 'gpt-4.1-mini', 'gpt-4.1']);
  return allowed.has(requested) ? requested : 'gpt-5-mini';
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

async function verifySupabaseUser(authorization) {
  if (!authorization?.startsWith('Bearer ')) return null;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: authorization,
    },
  });
  if (!response.ok) return null;
  return response.json();
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    send(res, 405, { ok: false, error: 'POST 요청만 허용됩니다.' });
    return;
  }

  try {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      send(res, 500, {
        ok: false,
        error: 'Vercel 환경변수 OPENAI_API_KEY가 등록되지 않았습니다.',
      });
      return;
    }

    const authorization = req.headers.authorization || '';
    const user = await verifySupabaseUser(authorization);
    if (!user?.id) {
      send(res, 401, { ok: false, error: '로그인 세션을 확인할 수 없습니다.' });
      return;
    }

    const body = await readJsonBody(req);
    const text = String(body?.text || '').trim();
    const images = Array.isArray(body?.images) ? body.images.slice(0, 3) : [];
    const prompt = String(body?.prompt || '').trim();

    if (!text && !images.length) {
      send(res, 400, { ok: false, error: '분석할 메시지 또는 이미지가 없습니다.' });
      return;
    }
    if (!prompt) {
      send(res, 400, { ok: false, error: 'AI 발주 프롬프트가 비어 있습니다.' });
      return;
    }

    const date = String(body?.date || '');
    const channels = Array.isArray(body?.channels) ? body.channels : [];
    const items = Array.isArray(body?.items) ? body.items : [];
    const channelDefs = Array.isArray(body?.channelDefs) ? body.channelDefs : [];
    const itemDefs = Array.isArray(body?.itemDefs) ? body.itemDefs : [];

    const contextText = [
      `시스템 기준일: ${date}`,
      `허용 매출처명: ${JSON.stringify(channels)}`,
      `허용 품목명: ${JSON.stringify(items)}`,
      `매출처 코드 정의: ${JSON.stringify(channelDefs)}`,
      `품목 코드 정의: ${JSON.stringify(itemDefs)}`,
      '',
      '사용자 발주 메시지:',
      text || '(텍스트 없음, 첨부 이미지만 분석)',
    ].join('\n');

    const content = [{ type: 'input_text', text: contextText }];
    for (const image of images) {
      const dataUrl = String(image?.dataUrl || '');
      if (/^data:image\/(png|jpe?g|webp);base64,/i.test(dataUrl)) {
        content.push({ type: 'input_image', image_url: dataUrl, detail: 'high' });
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
    };

    const openaiResponse = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: allowedModel(body?.model),
        instructions: prompt,
        input: [{ role: 'user', content }],
        text: {
          format: {
            type: 'json_schema',
            name: 'bpone_order_message',
            strict: true,
            schema,
          },
        },
        max_output_tokens: 10000,
      }),
    });

    const openaiData = await openaiResponse.json();
    if (!openaiResponse.ok) {
      const message = openaiData?.error?.message || `OpenAI API 오류 (${openaiResponse.status})`;
      send(res, openaiResponse.status >= 500 ? 502 : 400, { ok: false, error: message });
      return;
    }

    const raw = outputText(openaiData);
    if (!raw) {
      send(res, 502, { ok: false, error: 'OpenAI가 분석 결과를 반환하지 않았습니다.' });
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      send(res, 502, { ok: false, error: 'AI 분석 결과 JSON을 해석하지 못했습니다.' });
      return;
    }

    send(res, 200, {
      ok: true,
      date: parsed.date || date,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      unmatched: Array.isArray(parsed.unmatched) ? parsed.unmatched : [],
      model: allowedModel(body?.model),
      responseId: openaiData?.id || '',
    });
  } catch (error) {
    send(res, 500, {
      ok: false,
      error: error instanceof Error ? error.message : 'AI 분석 서버 오류',
    });
  }
}
