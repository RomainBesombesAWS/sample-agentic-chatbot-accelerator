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
      executionMode
      isFavorite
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
      executionMode
      isFavorite
      __typename
    }
    __typename
  }
}
` as GeneratedQuery<
  APITypes.GetSessionQueryVariables,
  APITypes.GetSessionQuery
>;
export const getPresignedUrl = /* GraphQL */ `query GetPresignedUrl(
  $s3Uri: String!
  $pageNumber: Int
  $privateDataRole: Boolean
) {
  getPresignedUrl(
    s3Uri: $s3Uri
    pageNumber: $pageNumber
    privateDataRole: $privateDataRole
  )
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
    executionMode
    isFavorite
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListConfigurationsQueryVariables,
  APITypes.ListConfigurationsQuery
>;
export const getFavoriteConfiguration = /* GraphQL */ `query GetFavoriteConfiguration {
  getFavoriteConfiguration
}
` as GeneratedQuery<
  APITypes.GetFavoriteConfigurationQueryVariables,
  APITypes.GetFavoriteConfigurationQuery
>;
export const listKnowledgeBases = /* GraphQL */ `query ListKnowledgeBases {
  listKnowledgeBases {
    name
    id
    arn
    owner
    description
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListKnowledgeBasesQueryVariables,
  APITypes.ListKnowledgeBasesQuery
>;
export const listDataSources = /* GraphQL */ `query ListDataSources($kbId: String!) {
  listDataSources(kbId: $kbId) {
    name
    id
    prefixes
    description
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListDataSourcesQueryVariables,
  APITypes.ListDataSourcesQuery
>;
export const listDocuments = /* GraphQL */ `query ListDocuments($prefixes: [String!]!) {
  listDocuments(prefixes: $prefixes) {
    id
    name
    uri
    documentType
    inputPrefix
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListDocumentsQueryVariables,
  APITypes.ListDocumentsQuery
>;
export const getInputPrefix = /* GraphQL */ `query GetInputPrefix($kbId: String!, $dataSourceID: String!) {
  getInputPrefix(kbId: $kbId, dataSourceID: $dataSourceID)
}
` as GeneratedQuery<
  APITypes.GetInputPrefixQueryVariables,
  APITypes.GetInputPrefixQuery
>;
export const checkOnProcessStarted = /* GraphQL */ `query CheckOnProcessStarted($s3ObjectNames: [String!]!) {
  checkOnProcessStarted(s3ObjectNames: $s3ObjectNames)
}
` as GeneratedQuery<
  APITypes.CheckOnProcessStartedQueryVariables,
  APITypes.CheckOnProcessStartedQuery
>;
export const checkOnProcessCompleted = /* GraphQL */ `query CheckOnProcessCompleted($s3ObjectNames: [String!]!) {
  checkOnProcessCompleted(s3ObjectNames: $s3ObjectNames)
}
` as GeneratedQuery<
  APITypes.CheckOnProcessCompletedQueryVariables,
  APITypes.CheckOnProcessCompletedQuery
>;
export const checkOnDocumentsRemoved = /* GraphQL */ `query CheckOnDocumentsRemoved($s3ObjectNames: [String!]!) {
  checkOnDocumentsRemoved(s3ObjectNames: $s3ObjectNames)
}
` as GeneratedQuery<
  APITypes.CheckOnDocumentsRemovedQueryVariables,
  APITypes.CheckOnDocumentsRemovedQuery
>;
export const checkOnSyncInProgress = /* GraphQL */ `query CheckOnSyncInProgress($kbId: String!) {
  checkOnSyncInProgress(kbId: $kbId)
}
` as GeneratedQuery<
  APITypes.CheckOnSyncInProgressQueryVariables,
  APITypes.CheckOnSyncInProgressQuery
>;
export const getData = /* GraphQL */ `query GetData($s3Uri: String!, $privateDataRole: Boolean) {
  getData(s3Uri: $s3Uri, privateDataRole: $privateDataRole)
}
` as GeneratedQuery<APITypes.GetDataQueryVariables, APITypes.GetDataQuery>;
export const getPredefinedQuestions = /* GraphQL */ `query GetPredefinedQuestions {
  getPredefinedQuestions
}
` as GeneratedQuery<
  APITypes.GetPredefinedQuestionsQueryVariables,
  APITypes.GetPredefinedQuestionsQuery
>;
export const getDocumentMetadata = /* GraphQL */ `query GetDocumentMetadata($documentId: String!) {
  getDocumentMetadata(documentId: $documentId)
}
` as GeneratedQuery<
  APITypes.GetDocumentMetadataQueryVariables,
  APITypes.GetDocumentMetadataQuery
>;
export const listBedrockAgents = /* GraphQL */ `query ListBedrockAgents {
  listBedrockAgents {
    id
    name
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListBedrockAgentsQueryVariables,
  APITypes.ListBedrockAgentsQuery
>;
export const listAgentAliases = /* GraphQL */ `query ListAgentAliases($agentId: String!) {
  listAgentAliases(agentId: $agentId) {
    id
    name
    version
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListAgentAliasesQueryVariables,
  APITypes.ListAgentAliasesQuery
>;
export const listAgentKnowledgeBases = /* GraphQL */ `query ListAgentKnowledgeBases($agentId: String!, $agentVersion: String!) {
  listAgentKnowledgeBases(agentId: $agentId, agentVersion: $agentVersion) {
    name
    id
    arn
    owner
    description
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListAgentKnowledgeBasesQueryVariables,
  APITypes.ListAgentKnowledgeBasesQuery
>;
export const listStrandsAgents = /* GraphQL */ `query ListStrandsAgents {
  listStrandsAgents {
    agentName
    isPrivate
    numberOfVersions
    latestVersion
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListStrandsAgentsQueryVariables,
  APITypes.ListStrandsAgentsQuery
>;
export const listStrandAgentVersion = /* GraphQL */ `query ListStrandAgentVersion($agentName: String!) {
  listStrandAgentVersion(agentName: $agentName)
}
` as GeneratedQuery<
  APITypes.ListStrandAgentVersionQueryVariables,
  APITypes.ListStrandAgentVersionQuery
>;
export const getStrandsAgentConfig = /* GraphQL */ `query GetStrandsAgentConfig($agentName: String!, $agentVersion: Int!) {
  getStrandsAgentConfig(agentName: $agentName, agentVersion: $agentVersion)
}
` as GeneratedQuery<
  APITypes.GetStrandsAgentConfigQueryVariables,
  APITypes.GetStrandsAgentConfigQuery
>;
export const listAvailableTools = /* GraphQL */ `query ListAvailableTools {
  listAvailableTools {
    name
    description
    invokesSubAgent
    __typename
  }
}
` as GeneratedQuery<
  APITypes.ListAvailableToolsQueryVariables,
  APITypes.ListAvailableToolsQuery
>;
