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
  response.appendHeader('Access-Control-Allow-Methods', 'OPTIONS, POST');
  response.appendHeader('Access-Control-Allow-Headers', 'Content-Type');
  response.appendHeader('Access-Control-Allow-Credentials', 'true');
  response.appendHeader('Content-Type', 'application/json');

  // --- Preflight ---
  const method = event.httpMethod || event.request?.method;
  if (method === 'OPTIONS') {
    console.log('[join-conversation] CORS preflight response sent');
    response.setStatusCode(204);
    return callback(null, response);
  }

  try {
    // Accept JSON body (Runtime V2 passes parsed fields on event for JSON)
    let payload = {};
    try { payload = typeof event.body === 'string' ? JSON.parse(event.body) : (event || {}); } catch {}
    const { conversationSid, queueSid, workerSid } = payload;

    if (!conversationSid) {
      response.setStatusCode(400);
      response.setBody({ error: 'Missing conversationSid' });
      return callback(null, response);
    }

    // Create Interaction linked to existing Conversation
    const interaction = await client.flexApi.v1.interactions.create({
      channel: {
        type: 'whatsapp',
        initiated_by: 'customer',
        properties: { media_channel_sid: conversationSid },
      },
      routing: {
        properties: {
          workspace_sid: context.TWILIO_TASKROUTER_WORKSPACE_SID,
          task_channel_unique_name: 'chat',
          queue_sid: queueSid,
          worker_sid: workerSid,
          attributes: { conversationSid },
        },
      },
    });

    // Optional explicit Invite (queue or worker) to generate a routed task
    if (queueSid || workerSid) {
      await client.flexApi.v1
        .interactions(interaction.sid)
        .channels(interaction.channel.sid)
        .invites.create({
          routing: {
            properties: {
              workspace_sid: context.TWILIO_TASKROUTER_WORKSPACE_SID,
              task_channel_unique_name: 'chat',
              queue_sid: queueSid,
              worker_sid: workerSid,
              attributes: { conversationSid },
            },
          },
        });
    }

    response.setStatusCode(201);
    response.setBody({ interactionSid: interaction.sid });
    return callback(null, response);
  } catch (err) {
    console.error('[join-conversation] Error:', err);
    response.setStatusCode(500);
    response.setBody({ error: err.message });
    return callback(null, response);
  }
};
