#!/bin/bash

# -------------------------------------------------------------------------
# Copyright 2025 Amazon.com, Inc. or its affiliates. All Rights Reserved.
#
# This is AWS Content subject to the terms of the Customer Agreement
# -------------------------------------------------------------------------

# Script to convert PPT/PPTX/PPS/PPSX/ODP files to PDFs using LibreOffice
# This script is designed to be used in an AWS Lambda environment

log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

EVENT_DATA=$(cat)

S3_BUCKET=$(echo "$EVENT_DATA" | grep -o '"bucket":"[^"]*"' | cut -d'"' -f4)
S3_KEY_IN=$(echo "$EVENT_DATA" | grep -o '"keyIn":"[^"]*"' | cut -d'"' -f4)
S3_KEY_OUT=$(echo "$EVENT_DATA" | grep -o '"keyOut":"[^"]*"' | cut -d'"' -f4)

if [ -z "$S3_BUCKET" ] || [ -z "$S3_KEY_IN" ] || [ -z "$S3_KEY_OUT" ]; then
    log "ERROR: Required parameters not found in event data"
    log "Required: bucket, keyIn, keyOut"
    log "Event data: $EVENT_DATA"
    exit 1
fi

TEMP_DIR=$(mktemp -d)
log "Created temporary directory: $TEMP_DIR"

cleanup() {
    log "Cleaning up temporary files"
    rm -rf "$TEMP_DIR"
}
trap cleanup EXIT

FILE_EXT=$(echo "$S3_KEY_IN" | awk -F. '{print tolower($NF)}')
log "Detected file extension: $FILE_EXT"

INPUT_FILE="$TEMP_DIR/input.$FILE_EXT"
log "Downloading s3://$S3_BUCKET/$S3_KEY_IN to $INPUT_FILE"
aws s3 cp "s3://$S3_BUCKET/$S3_KEY_IN" "$INPUT_FILE"

BASE_NAME=$(basename "$INPUT_FILE" | sed 's/\.[^.]*$//')
log "Base filename: $BASE_NAME"

log "Converting $FILE_EXT to PDF using LibreOffice"
libreoffice --headless --convert-to pdf --outdir "$TEMP_DIR" "$INPUT_FILE"

PDF_FILE="$TEMP_DIR/$BASE_NAME.pdf"
if [ ! -f "$PDF_FILE" ]; then
    log "ERROR: PDF file not created"
    exit 1
fi

log "Uploading $PDF_FILE to s3://$S3_BUCKET/$S3_KEY_OUT"
aws s3 cp "$PDF_FILE" "s3://$S3_BUCKET/$S3_KEY_OUT"

log "Conversion completed successfully"

cat << EOF
{
  "statusCode": 200,
  "body": {
    "status": "success",
    "message": "Successfully converted PowerPoint to PDF",
    "metadata": {
      "sourceFormat": "$FILE_EXT",
      "targetFormat": "pdf",
      "sourcePath": "$S3_KEY_IN",
      "targetPath": "$S3_KEY_OUT"
    }
  }
}
EOF
