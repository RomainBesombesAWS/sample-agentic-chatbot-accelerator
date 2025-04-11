# ------------------------------------------------------------------------ #
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.

# This is AWS Content subject to the terms of the Customer Agreement
#
# Helper functions for OpenSearch Serverless
# ------------------------------------------------------------------------ #
from __future__ import annotations

import boto3
from typing import TYPE_CHECKING, Union, Sequence, Mapping
from opensearchpy import OpenSearch, AWSV4SignerAuth, RequestsHttpConnection

from .types import (
    VectorDatabaseConfiguration,
    MetadataManagementField,
)

if TYPE_CHECKING:
    from aws_lambda_powertools import Logger
    from logging import Logger as StdLogger


class IndexManager:

    __vector_field_name__ = "bedrock-knowledge-base-default-vector"
    __text_chunk_name__ = "AMAZON_BEDROCK_TEXT_CHUNK"
    __metadata_name__ = "AMAZON_BEDROCK_METADATA"

    def __init__(
        self, collection_id: str, aws_region: str, logger: Union[Logger, StdLogger]
    ):
        os_endpoint = f"{collection_id}.{aws_region}.aoss.amazonaws.com"
        self._collection_id = collection_id
        self._client = OpenSearch(
            hosts=[
                {
                    "host": os_endpoint,
                    "port": 443,
                }
            ],
            http_auth=AWSV4SignerAuth(
                boto3.Session().get_credentials(), aws_region, "aoss"
            ),
            use_ssl=True,
            verify_certs=True,
            connection_class=RequestsHttpConnection,
            pool_maxsize=10,
        )
        self._logger = logger

    def index_exists(self, index_name: str) -> bool:
        exists = bool(self._client.indices.exists(index_name))
        self._logger.info(f"Does index {index_name} exist? {exists}")
        return exists

    def create_index(
        self, index_name: str, config: VectorDatabaseConfiguration
    ) -> None:
        if self.index_exists(index_name):
            self._logger.info(
                f"The index {index_name} exists already in collection {self._collection_id}"
            )
            return

        try:
            metadata_definition = [
                MetadataManagementField(
                    field=self.__text_chunk_name__, data_type="text", filterable=True
                ),
                MetadataManagementField(
                    field=self.__metadata_name__, data_type="text", filterable=False
                ),
            ]
            mapping = self._create_mapping(config, metadata_definition)
            self._logger.info(mapping)
            setting = self._create_setting()
            self._logger.info(setting)

            self._client.indices.create(
                index_name,
                body={
                    "settings": setting,
                    "mappings": mapping,
                },
                params={"wait_for_active_shards": "all"},
            )
            self._logger.info(
                f"Successfully started the creation of index {index_name}"
            )

        except Exception as err:
            self._logger.error(f"Error creating index: {err}")
            self._logger.exception(err)

    @classmethod
    def _create_mapping(
        cls,
        config: VectorDatabaseConfiguration,
        metadata_definition: Sequence[MetadataManagementField],
    ) -> Mapping:
        mapping = {
            "properties": {
                cls.__vector_field_name__: {
                    "type": "knn_vector",
                    "dimension": config.dimension,
                    "data_type": config.precision.value,
                    "method": {
                        "engine": "faiss",
                        "space_type": config.distance_type.value,
                        "name": "hnsw",
                        "parameters": {},
                    },
                },
                "id": {
                    "type": "text",
                    "fields": {"keyword": {"type": "keyword", "ignore_above": 256}},
                },
            },
        }
        for metadata in metadata_definition:
            mapping["properties"][metadata.field] = {
                "type": metadata.data_type,
                "index": metadata.filterable_as_str,
            }
        return mapping

    @staticmethod
    def _create_setting() -> Mapping:
        return {
            "index": {
                "number_of_shards": "2",
                "knn.algo_param": {"ef_search": "512"},
                "knn": "true",
            },
        }
