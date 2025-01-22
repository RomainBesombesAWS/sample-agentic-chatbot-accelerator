# Architecture

Todo: add architecture diagram.

## FAQs

---
*Q: Why use CDK typescript instead of CDK python?*

**draft**

> Using CDK TypeScript instead of CDK Python offers some significant advantages. First, TypeScript's static typing and compile-time checks provide earlier detection of infrastructure misconfigurations, reducing the risk of deployment failures that would only be caught at runtime with Python. The TypeScript compiler acts as a first line of defense against common mistakes in resource configuration and property names. Second, TypeScript's type system provides superior IDE support with better auto-completion, inline documentation, and real-time error detection, making it easier to discover and correctly use AWS constructs' properties and methods. Additionally, since CDK itself is developed in TypeScript, new features and constructs are available first in TypeScript, with other language bindings following later. This means TypeScript users get access to the latest AWS features and bug fixes sooner. Furthermore, given that our frontend is built with React/TypeScript, using TypeScript for infrastructure code maintains consistency in the development stack, allowing developers to work seamlessly across both application and infrastructure code. This consistency is particularly valuable when sharing types and interfaces between frontend, backend, and infrastructure code, especially for AppSync schema definitions and API contracts.****

---

*Q: OK, but why is Python used for Lambda functions?*

**draft**

> While we use TypeScript for infrastructure code, Python remains the optimal choice for our Lambda functions for two key reasons. First, AWS Lambda Powertools for Python provides an extensive, mature set of utilities specifically designed for building Lambda functions, offering robust features for logging, tracing, metrics, and parameter store access with minimal configuration. More importantly, Python is the de facto standard in the data science and machine learning community, with extensive libraries and tools for AI/ML tasks. Given that our Lambda functions interact with Bedrock and may need to perform data processing or model-related tasks, using Python allows us to leverage this rich ecosystem and makes it easier to integrate code snippets and examples from the AI/ML community. This choice also makes our codebase more accessible and maintainable for ML professionals who might need to contribute to or modify the AI-related aspects of our application, as they are typically more comfortable with Python than TypeScript.


---
*Q: Why React for frontend?*

**draft AI Generated and reviewed answer**

> React, when paired with CloudFront, offers several compelling advantages over Python-based web applications. As a client-side JavaScript library, React applications can be entirely static and cached at CloudFront's edge locations worldwide, resulting in significantly faster load times and reduced latency for users across different geographical regions. Unlike Python web applications that require server-side rendering for each request, React applications can be built into static assets (HTML, CSS, and JavaScript) that are distributed and served directly from CloudFront's CDN, minimizing the need for constant server processing and reducing operational costs. React's component-based architecture and virtual DOM also enable smooth, dynamic user interactions without full page reloads, while CloudFront's caching capabilities ensure these interactive features remain responsive globally. Additionally, this architecture provides better scalability since the static files can handle millions of concurrent users without requiring additional backend resources, unlike Python applications that might need multiple server instances to handle similar loads. The combination of React and CloudFront also offers improved security through CloudFront's built-in DDoS protection and SSL/TLS encryption, while maintaining the ability to interact with backend services when needed through APIs. Furthermore, considering that the majority of our customers already maintain their own JavaScript-based frontend applications, choosing React aligns with their technical stack. Even though customers will need to adapt and customize the frontend to their specific needs, sharing the same fundamental technology stack significantly simplifies the integration process and makes it more straightforward for their development teams to understand, modify, and maintain the code.

---

*Q: Why AppSync instead of API Gateway Websocket?*

**draft AI Generated and reviewed answer**

> AppSync offers several distinct advantages over API Gateway WebSockets for implementing chatbot functionality. First, AppSync's native GraphQL support provides a more structured and efficient way to handle real-time data exchanges, allowing clients to specify exactly what data they need and reducing unnecessary network traffic. While API Gateway WebSockets require manual implementation of connection management, message broadcasting, and subscription handling, AppSync automatically manages these complexities through its built-in subscription system and connection management. Additionally, GraphQL's schema-first approach serves as self-documenting API documentation, providing clear visibility into available operations, data types, and relationships, which significantly improves the developer experience and reduces the time needed for API integration and understanding.

---

*Q: Why using SNS/SQS and Lambda behind the API instead of directly calling a Lambda?*

**draft AI Generated and reviewed answer**

> This architectural pattern provides several key advantages for handling AI-powered chat interactions. By decoupling the API from direct Bedrock processing through SNS/SQS, we achieve better reliability and scalability. The SQS queues act as buffers, preventing system overload during traffic spikes and ensuring no messages are lost if the processing lambdas experience issues. SNS's fan-out capability allows for future extensibility, as we can easily add new subscribers for different purposes (like logging, analytics, or alternative processing paths) without modifying the existing flow. The separation between input and output directions through different SQS queues helps manage message flow control and prevents potential circular references. This architecture also provides built-in retry capabilities through SQS's visibility timeout and dead-letter queues, crucial for handling temporary failures in Bedrock API calls or processing errors. The asynchronous nature of this pattern enables better resource utilization and cost optimization, as the system can automatically scale based on actual load. Additionally, this pattern makes it easier to implement message filtering, routing based on message attributes, and monitoring at different stages of the processing pipeline. The use of managed services (SNS, SQS, Lambda) minimizes operational overhead while providing high availability and durability guarantees. From a development perspective, this separation of concerns makes the system easier to test, debug, and maintain, as each component has a clear, single responsibility.

---