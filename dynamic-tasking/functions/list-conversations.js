exports.handler = async function (context, event, callback) {
  const client = context.getTwilioClient();
  const response = new Twilio.Response();

  // --- CORS Headers ---
  const requestOrigin =
    event.headers?.origin || event.request?.headers?.origin || '';
  const allowedOrigins = ['http://localhost:3000', 'https://flex.twilio.com'];
  const allowOrigin = allowedOrigins.includes(requestOrigin) ? requestOrigin : null;

  // If origin is not explicitly allowed, reject the request. We must not return
  // '*' when credentials are included.
  if (!allowOrigin) {
    response.appendHeader('Content-Type', 'application/json');
    response.setStatusCode(403);
    response.setBody({ error: 'Origin not allowed' });
    return callback(null, response);
  }

  response.appendHeader('Access-Control-Allow-Origin', allowOrigin);
  response.appendHeader('Access-Control-Allow-Methods', 'OPTIONS, GET');
  response.appendHeader('Access-Control-Allow-Headers', 'Content-Type');
  response.appendHeader('Access-Control-Allow-Credentials', 'true');
  response.appendHeader('Content-Type', 'application/json');

  // --- Preflight ---
  const method = event.httpMethod || event.request?.method;
  if (method === 'OPTIONS') {
    console.log('[list-conversations] CORS preflight response sent');
    response.setStatusCode(204);
    return callback(null, response);
  }

  try {
    const search = event.search || '';

    // Active Conversations
    const convs = await client.conversations.v1.conversations.list({
      state: 'active',
      limit: 100,
    });

    const results = [];
    for (const c of convs) {
      const attrs = JSON.parse(c.attributes || '{}');

      // Optional env-based server-side filters
      if (context.FILTER_CATEGORY && attrs.category !== context.FILTER_CATEGORY) continue;
      if (context.FILTER_QUEUE && attrs.queue !== context.FILTER_QUEUE) continue;

      if (search) {
        // Pull participants to find WhatsApp customer addr
        const parts = await client.conversations.v1.conversations(c.sid).participants.list({ limit: 50 });
        const cust = parts.find(p => p.messagingBinding?.address);
        const addr = cust?.messagingBinding?.address || '';
        if (!addr.includes(search)) continue;

        results.push({
          sid: c.sid,
          customerAddress: addr,
          queueName: attrs.queue,
          attributes: attrs,
        });
      } else {
        results.push({
          sid: c.sid,
          customerAddress: undefined,
          queueName: attrs.queue,
          attributes: attrs,
        });
      }
    }

    response.setStatusCode(200);
    response.setBody({ conversations: results });
    return callback(null, response);
  } catch (err) {
    console.error('[list-conversations] Error:', err);
    response.setStatusCode(500);
    response.setBody({ error: err.message });
    return callback(null, response);
  }
};
