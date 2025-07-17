# -------------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -------------------------------------------------------------------------
FROM public.ecr.aws/servicetarget/libreoffice-lambda-base-image:latest

RUN yum update -y && \
    yum install -y awscli && \
    yum clean all && rm -rf /var/cache/yum

COPY convert.sh /var/task/
COPY bootstrap /var/runtime/bootstrap

RUN chmod +x /var/task/convert.sh && \
    chmod +x /var/runtime/bootstrap

ENV LAMBDA_TASK_ROOT=/var/task

ENTRYPOINT ["/var/runtime/bootstrap"]
