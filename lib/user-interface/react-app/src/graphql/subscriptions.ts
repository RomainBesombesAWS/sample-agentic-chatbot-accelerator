/* tslint:disable */
/* eslint-disable */
// this is an auto generated file. This will be overwritten

import * as APITypes from "../API";
type GeneratedSubscription<InputType, OutputType> = string & {
  __generatedSubscriptionInput: InputType;
  __generatedSubscriptionOutput: OutputType;
};

export const receiveMessages = /* GraphQL */ `subscription ReceiveMessages($sessionId: String) {
  receiveMessages(sessionId: $sessionId) {
    data
    sessionId
    userId
    __typename
  }
}
` as GeneratedSubscription<
  APITypes.ReceiveMessagesSubscriptionVariables,
  APITypes.ReceiveMessagesSubscription
>;
export const receiveEndpointsDeletionNotification = /* GraphQL */ `subscription ReceiveEndpointsDeletionNotification($agentRuntimeId: String!) {
  receiveEndpointsDeletionNotification(agentRuntimeId: $agentRuntimeId) {
    agentRuntimeId
    __typename
  }
}
` as GeneratedSubscription<
  APITypes.ReceiveEndpointsDeletionNotificationSubscriptionVariables,
  APITypes.ReceiveEndpointsDeletionNotificationSubscription
>;
