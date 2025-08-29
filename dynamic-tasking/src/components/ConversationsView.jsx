// src/components/ConversationsView.jsx
import React, { useState, useEffect, useCallback } from 'react';
import * as Flex from '@twilio/flex-ui';
import { Table, TBody, Td, Th, Tr } from '@twilio-paste/core/table';
import { Button } from '@twilio-paste/core/button';
import { Input } from '@twilio-paste/core/input';
import { Modal, ModalHeader, ModalBody, ModalFooter } from '@twilio-paste/core/modal';

const SERVERLESS_DOMAIN = 'https://dynamic-tasking-plugin-8421.twil.io';
const LIST_URL = `${SERVERLESS_DOMAIN}/list-conversations`;
const DETAILS_URL = `${SERVERLESS_DOMAIN}/get-conversation-details`;
const JOIN_URL = `${SERVERLESS_DOMAIN}/join-conversation`;

// Build auth header from Flex JWT (works for protected Twilio Functions)
function authHeaders() {
  const token = Flex.Manager.getInstance()?.user?.token || '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

const safeJSON = (maybe) => {
  if (!maybe) return {};
  if (typeof maybe === 'object') return maybe;
  try {
    return JSON.parse(maybe);
  } catch {
    return {};
  }
};

// Pull from multiple likely places, falling back gracefully
function deriveCustomerAddress(conv, details) {
  const a = safeJSON(conv?.attributes);
  // From list payload or attributes
  const cand =
    conv?.customerAddress ||
    a?.customerAddress ||
    a?.from ||
    a?.customer?.address ||
    a?.customer_phone ||
    a?.customerNumber ||
    // From details payload (participants – prefer non-proxy)
    details?.customerAddress ||
    (details?.participants || details?.conversation?.participants || [])
      .find?.((p) => !p?.proxyAddress)?.address ||
    // From list payload participants, if any
    (conv?.participants || []).find?.((p) => !p?.proxyAddress)?.address;

  return cand || '';
}

function deriveQueueName(conv, details) {
  const a = safeJSON(conv?.attributes);
  return (
    conv?.queueName ||
    a?.queueName ||
    a?.queue ||
    details?.queueName ||
    a?.routing?.queue ||
    ''
  );
}

function deriveCategory(conv) {
  const a = safeJSON(conv?.attributes);
  return (
    a?.category ||
    a?.caseCategory ||
    (Array.isArray(a?.tags) ? a.tags[0] : '') ||
    conv?.category ||
    ''
  );
}

export default function ConversationsView({ flex, manager }) {
  const [conversations, setConversations] = useState([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(false);
  // Cache details per conversation SID so table cells can use richer info
  const [detailsBySid, setDetailsBySid] = useState({});

  const fetchConversations = useCallback(
    async (term) => {
      setLoading(true);
      try {
        const url = `${LIST_URL}?search=${encodeURIComponent(term || '')}`;
        const resp = await fetch(url, {
          method: 'GET',
          headers: { ...authHeaders(), 'Content-Type': 'application/json' },
          credentials: 'omit',
        });
        if (!resp.ok) {
          const text = await resp.text().catch(() => '');
          throw new Error(`Request failed (${resp.status}) ${text}`);
        }
        const data = await resp.json();

        // Normalize attributes to objects for easy access
        const normalized = (data.conversations || []).map((c) => ({
          ...c,
          attributes: safeJSON(c.attributes),
        }));

        setConversations(normalized);
        return normalized;
      } catch (err) {
        Flex.Notifications.showNotification('ConversationListError', { message: err.message });
        return [];
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      const result = await fetchConversations(search);
      if (!alive) return;
      // nothing else
    })();
    return () => {
      alive = false;
    };
  }, [search, fetchConversations]);

  // Magic link handler
  useEffect(() => {
    let alive = true;
    const params = new URLSearchParams(window.location.search);
    const customerAddress = params.get('customer-address');
    if (customerAddress) {
      (async () => {
        const matches = await fetchConversations(customerAddress);
        if (!alive) return;

        if (matches.length === 0) {
          Flex.Notifications.showNotification('ConversationNotFound', {
            message: customerAddress,
          });
          return;
        }
        const conv = matches[0];
        setSelected(conv);
        try {
          const resp = await fetch(`${DETAILS_URL}?sid=${conv.sid}`, {
            method: 'GET',
            headers: { ...authHeaders(), 'Content-Type': 'application/json' },
            credentials: 'omit',
          });
          if (!resp.ok) {
            const text = await resp.text().catch(() => '');
            throw new Error(`Request failed (${resp.status}) ${text}`);
          }
          const data = await resp.json();
          if (!alive) return;
          setDetails(data);
          setDetailsBySid((prev) => ({ ...prev, [conv.sid]: data }));
        } catch (err) {
          Flex.Notifications.showNotification('ConversationDetailsError', {
            message: err.message || 'Failed to fetch conversation details',
          });
        }
        await handleJoin(conv); // optional: auto-join
      })();
    }
    return () => {
      alive = false;
    };
  }, [fetchConversations]);

  // View button handler
  async function handleView(conversation) {
    setSelected(conversation);
    try {
      const resp = await fetch(`${DETAILS_URL}?sid=${conversation.sid}`, {
        method: 'GET',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        credentials: 'omit',
      });
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        throw new Error(`Request failed (${resp.status}) ${text}`);
      }
      const data = await resp.json();
      setDetails(data);
      setDetailsBySid((prev) => ({ ...prev, [conversation.sid]: data }));
    } catch (err) {
      Flex.Notifications.showNotification('ConversationDetailsError', { message: err.message });
    }
  }

  // Join conversation -> Create Interaction (server uses media_channel_sid)
  async function handleJoin(conversation) {
    const token = Flex.Manager.getInstance().user.token;
    const workerSid = manager?.workerClient?.sid || '';

    const cached = detailsBySid[conversation.sid];
    const customerAddress = deriveCustomerAddress(conversation, cached);

    if (!customerAddress) {
      Flex.Notifications.showNotification('JoinConversationError', {
        message: 'Missing customer address (expected whatsapp:+E164)',
      });
      return;
    }

    try {
      console.log('[Join] request', {
        conversationSid: conversation.sid,
        customerAddress,
        workerSid,
      });

      const resp = await fetch(JOIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        credentials: 'omit',
        body: JSON.stringify({
          conversationSid: conversation.sid,  // <-- fixed
          customerAddress,                    // <-- derived whatsapp:+E164
          workerSid,                          // WR… (known_worker)
        }),
      });

      const data = await resp.json().catch(() => ({}));
      console.log('[Join] response', resp.status, data);

      if (!resp.ok || !data?.ok) {
        throw new Error(data?.error || `HTTP ${resp.status}`);
      }

      Flex.Notifications.showNotification('JoinConversationSuccess');
    } catch (err) {
      console.error('[Join] error', err);
      Flex.Notifications.showNotification('JoinConversationError', {
        message: err?.message || String(err),
      });
    }
  }


  return (
    <div style={{ padding: '1rem' }}>
      <Input
        type="text"
        placeholder="Search by customer (e.g., whatsapp:+5511999...)"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        insertBefore={<span aria-hidden>🔍</span>}
      />

      <Table
        variant="default"
        aria-label="Active conversations"
        tableLayout="auto"
        marginTop="space40"
      >
        <TBody>
          <Tr>
            <Th>Customer</Th>
            <Th>Queue</Th>
            <Th>Category</Th>
            <Th>Actions</Th>
          </Tr>

          {conversations.map((conv) => {
            const cached = detailsBySid[conv.sid];
            const customer = deriveCustomerAddress(conv, cached) || '—';
            const queue = deriveQueueName(conv, cached) || '—';
            const category = deriveCategory(conv) || '—';

            return (
              <Tr key={conv.sid}>
                <Td>{customer}</Td>
                <Td>{queue}</Td>
                <Td>{category}</Td>
                <Td>
                  <Button
                    variant="secondary"
                    onClick={() => handleView(conv)}
                    marginRight="space20"
                  >
                    View
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() => handleJoin(conv)}
                    marginRight="space20"
                  >
                    Join
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      setConversations((prev) => prev.filter((c) => c.sid !== conv.sid));
                      if (selected?.sid === conv.sid) {
                        setSelected(null);
                        setDetails(null);
                      }
                    }}
                  >
                    Skip
                  </Button>
                </Td>
              </Tr>
            );
          })}
        </TBody>
      </Table>

      {selected && details && (
        <Modal
          isOpen
          size="default"
          ariaLabelledby="conversation-modal-header"
          onDismiss={() => {
            setSelected(null);
            setDetails(null);
          }}
        >
          <ModalHeader>
            <h2 id="conversation-modal-header">Conversation {selected.sid}</h2>
          </ModalHeader>
          <ModalBody>
            <p>
              <strong>Customer:</strong>{' '}
              {deriveCustomerAddress(selected, details) || '—'}
            </p>
            <p>
              <strong>Queue:</strong>{' '}
              {deriveQueueName(selected, details) || '—'}
            </p>
            <p>
              <strong>Category:</strong>{' '}
              {deriveCategory(selected) || '—'}
            </p>
            <p>
              <strong>Attributes:</strong>{' '}
              {JSON.stringify(safeJSON(selected.attributes))}
            </p>
            <hr />
            <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
              {(details.messages || []).map((msg) => (
                <div key={msg.sid}>
                  <strong>{msg.author}:</strong> {msg.body}
                  <br />
                  <small>{new Date(msg.dateCreated).toLocaleString()}</small>
                  <hr />
                </div>
              ))}
            </div>
          </ModalBody>
          <ModalFooter>
            <Button
              variant="primary"
              onClick={() => handleJoin(selected)}
              marginRight="space20"
            >
              Join
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setSelected(null);
                setDetails(null);
              }}
            >
              Close
            </Button>
          </ModalFooter>
        </Modal>
      )}
    </div>
  );
}
