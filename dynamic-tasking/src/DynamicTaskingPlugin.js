// src/index.js
import * as Flex from '@twilio/flex-ui';
import React from 'react';
import { FlexPlugin } from '@twilio/flex-plugin';
import { CustomizationProvider } from '@twilio-paste/core/customization';
import ConversationsView from './components/ConversationsView';

const PLUGIN_NAME = 'ConversationsPlugin';

export default class ConversationsPlugin extends FlexPlugin {
  constructor() {
    super(PLUGIN_NAME);
  }

  init(flex, manager) {
    // Allow Paste components inside Flex (Flex provides the theme)
    Flex.setProviders({
      PasteThemeProvider: CustomizationProvider,
    });

    // ---- Notifications (used in ConversationsView.jsx) ----
    // NOTE: We use {{message}} so showNotification(id, { message }) works.
    Flex.Notifications.registerNotification({
      id: 'ConversationListError',
      type: Flex.NotificationType.error,
      content: 'Failed to load conversations: {{message}}',
    });
    Flex.Notifications.registerNotification({
      id: 'ConversationDetailsError',
      type: Flex.NotificationType.error,
      content: 'Failed to load conversation details: {{message}}',
    });
    Flex.Notifications.registerNotification({
      id: 'ConversationNotFound',
      type: Flex.NotificationType.warning,
      content: 'No active conversation found for {{message}}',
    });
    Flex.Notifications.registerNotification({
      id: 'JoinConversationSuccess',
      type: Flex.NotificationType.success,
      content: 'Joined conversation successfully.',
    });
    Flex.Notifications.registerNotification({
      id: 'JoinConversationError',
      type: Flex.NotificationType.error,
      content: 'Failed to join conversation: {{message}}',
    });

    // ---- Custom view + explicit route for magic link ----
    flex.ViewCollection.Content.add(
      <Flex.View
        name="active-conversations"
        key="active-conversations"
        route={{ path: '/conversations/view' }}
      >
        <ConversationsView flex={flex} manager={manager} />
      </Flex.View>
    );

    // ---- SideNav entry ----
    flex.SideNav.Content.add(
      <Flex.SideLink
        key="active-conversations-link"
        icon="Message"
        showLabel
        isActive={() => manager.history.location.pathname.startsWith('/conversations/view')}
        onClick={() => flex.Actions.invokeAction('HistoryPush', '/conversations/view')}
      >
        Conversations
      </Flex.SideLink>
    );
  }
}
