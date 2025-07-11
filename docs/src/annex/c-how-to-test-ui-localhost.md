# How to test the UI from localhost


1. Deploy the stack at least once
2. Go to <distribution URL>/aws-exports.json where <distribution URL>  is the CDK output `UserInterfacePublicWebsiteUserInterfaceDomainName`
3. Copy/download the content  to lib/user-interface/react-app/public/aws-exports.json
4. Go to folder  `lib/user-interface/react-app`
5. Run npm run dev

Note that if you run npm run `build:dev`, the aws-exports.json  will be overwritten
