# Overview

The Logos Project is an enterprise-grade web application framework that leverages AWS Cloud Development Kit (CDK) to facilitate the development of sophisticated Retrieval-Augmented Generation (RAG) applications. Built on Amazon Bedrock Knowledge Bases, this solution provides a streamlined approach to implementing AI-powered information retrieval systems.

## Core Pillars

The current implementation focuses on three essential components:

1. **Simplified Bedrock Knowledge Bases Integration**: Streamlined access to Amazon's foundation models and knowledge base capabilities
2. **Robust Session Management**: Comprehensive handling of user interactions and conversation contexts
3. **Flexible Configuration Management**: Empowers users to experiment, optimize, and customize configurations based on their specific data requirements

## Design Philosophy

The project deliberately focuses on RAG capabilities without incorporating complex agent workflows. This intentional scope limitation serves two purposes:

- Maintains solution simplicity and manageability
- Enables focused optimization of knowledge base interactions, which form the foundation of more complex agent-based chatbots

## Technical Stack

Logos is built on a modern, cloud-native technology stack:

- **Infrastructure Layer**: AWS CDK with TypeScript for infrastructure as code
- **Document Processing**: AWS Step Functions for workflow orchestration
- **Backend Services**: Python-based serverless implementations
- **API Layer**: GraphQL powered by AWS AppSync
- **Frontend Interface**: React application utilizing AWS Cloudscape Design System

## Why this project?

Recent data from the Science Tracker quarterly review demonstrates that RAG remains a crucial component in our engagements (30 out of 50 cases), second only to prompt engineering, which appears in all engagements. This indicates that a tool simplifying Bedrock Knowledge Bases usage could provide significant value, both during:

* Initial scoping to assess RAG applicability
* PoC execution phases

While RAG shows high reuse potential, some might question the need for a new asset given the existence of ADOSEA. However, several factors justify this new initiative:


1. Current Gap: ADOSEA does not integrate with Amazon Bedrock Knowledge Bases.
2. Why Not Modify ADOSEA? Several factors make this impractical:
      1. Declining Maintenance: ADOSEA's codebase shows significantly decreasing activity:
         - Q3-2023: 635 commits
         - Q4-2023: 388 commits
         - Q1-2024: 43 commits
         - Q2-2024: 29 commits
         - Q3-2024: 2 commits
      2. Technical Limitations: Teams outside GenAIIC have identified two problematic areas in ADOSEA's tech stack:
         - Streamlit UI limitations
         - Python as the CDK language choice

This new asset addresses current limitations while leveraging modern, production-ready technologies. By utilizing Amazon Bedrock Knowledge Bases, TypeScript CDK, and Cloudscape components, it provides a maintainable, scalable solution that aligns with current best practices and customer needs for RAG applications.
