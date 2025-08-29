exports.handler = async function (context, event, callback) {
  const client = context.getTwilioClient();
  const response = new Twilio.Response();

  // --- CORS Headers ---
  const requestOrigin =
    event.headers?.origin || event.request?.headers?.origin || '';
  const allowedOrigins = ['http://localhost:3000', 'https://flex.twilio.com'];
  const allowOrigin = allowedOrigins.includes(requestOrigin) ? requestOrigin : null;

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
    console.log('[get-conversation-details] CORS preflight response sent');
    response.setStatusCode(204);
    return callback(null, response);
  }

  try {
    const { sid } = event;
    if (!sid) {
      response.setStatusCode(400);
      response.setBody({ error: 'Missing sid' });
      return callback(null, response);
    }

    const [conv, messages] = await Promise.all([
      client.conversations.v1.conversations(sid).fetch(),
      client.conversations.v1.conversations(sid).messages.list({ limit: 200 }),
    ]);

    response.setStatusCode(200);
    response.setBody({
      conversation: {
        sid: conv.sid,
        attributes: JSON.parse(conv.attributes || '{}'),
        state: conv.state,
      },
      messages: messages.map(m => ({
        sid: m.sid,
        author: m.author,
        body: m.body,
        dateCreated: m.dateCreated,
      })),
    });
    return callback(null, response);
  } catch (err) {
    console.error('[get-conversation-details] Error:', err);
    response.setStatusCode(500);
    response.setBody({ error: err.message });
    return callback(null, response);
  }
};
