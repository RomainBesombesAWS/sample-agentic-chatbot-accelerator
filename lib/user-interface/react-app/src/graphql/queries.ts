/* tslint:disable */
/* eslint-disable */
// this is an auto generated file. This will be overwritten

import * as APITypes from "../API";
type GeneratedQuery<InputType, OutputType> = string & {
  __generatedQueryInput: InputType;
  __generatedQueryOutput: OutputType;
};

export const listSessions = /* GraphQL */ `query ListSessions {
  listSessions {
    id
    title
    startTime
    history {
      type
      content
      messageId
      references
      feedback
      __typename
    }
    configuration {
      id
      isCustom
      value
      agentMode
      __typename
    }
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListSessionsQueryVariables,
  APITypes.ListSessionsQuery
>;
export const getSession = /* GraphQL */ `query GetSession($id: String!) {
  getSession(id: $id) {
    id
    title
    startTime
    history {
      type
      content
      messageId
      references
      feedback
      __typename
    }
    configuration {
      id
      isCustom
      value
      agentMode
      __typename
    }
    __typename
  }
}
` as GeneratedQuery<
  APITypes.GetSessionQueryVariables,
  APITypes.GetSessionQuery
>;
export const getPresignedUrl = /* GraphQL */ `query GetPresignedUrl($s3Uri: String!, $pageNumber: Int) {
  getPresignedUrl(s3Uri: $s3Uri, pageNumber: $pageNumber)
}
` as GeneratedQuery<
  APITypes.GetPresignedUrlQueryVariables,
  APITypes.GetPresignedUrlQuery
>;
export const listConfigurations = /* GraphQL */ `query ListConfigurations {
  listConfigurations {
    id
    isCustom
    value
    agentMode
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListConfigurationsQueryVariables,
  APITypes.ListConfigurationsQuery
>;
