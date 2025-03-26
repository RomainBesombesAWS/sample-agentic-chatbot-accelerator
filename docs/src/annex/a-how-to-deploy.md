# How to Deploy the Stack

You can choose between two deployment methods:

- Local Deployment: If you're familiar with local deployments, feel free to proceed directly. You will need: Node.js and docker installed.
- EC2 Deployment: For those who prefer cloud-based deployment, this guide provides instructions for deploying the stack from an EC2 instance.

If you are facing challenges with local deployment that might be because peculiarities of your local setting. In that case, please proceed with deployment from an EC2 instance as described in this guide.

**Note about Finch**

We heard that some users struggled when using `finch` instead of `docker` for deployment. If you find yourself in the same situation:

1. Open `~/.finch/finch.yaml` and set `rosetta: true`
2. Rebuild the finch VM:
      - `finch vm remove --force`
      - `finch vm init`

## IAM Role Setup

1. Create a new IAM role named `genaiic-deploy-from-ec2`:
    - Use "EC2" as trusted entity
    - Attach "AmazonS3FullAccess" policy
    - Validate the role
    - Modify and create an inline policy with the following JSON:

```json
{
    "Version": "2012-10-17",
    "Statement": [
        {
            "Effect": "Allow",
            "Action": ["sts:AssumeRole"],
            "Resource": ["arn:aws:iam::*:role/cdk-*"]
        }
    ]
}
```

## EC2 Instance Setup

1. Go to EC2 and launch a new instance:

    - Choose the Ubuntu AMI
    - Set storage to 100 GB
    - Attach a Key user pair (create one if you don't have one)
    - Expand advanced settings and attach the IAM role created in step 1

2. Once the instance is running, connect to it using "EC2 Instance Connect"

**Note:** For CDK bootstrap, you may need Admin rights.

## Instance Configuration

Once logged in, run the following commands:

### Install Node.js

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.0/install.sh | bash
source ~/.bashrc
nvm install 20
nvm use 20
```

### Install Docker

```bash
sudo apt update
sudo apt install docker.io
sudo systemctl start docker
sudo systemctl enable docker
sudo usermod -aG docker $USER
newgrp docker
sudo apt install docker-buildx
```

### Install AWS CLI

```bash
sudo apt install unzip
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install
```

## Download and Deploy

We assume that the code that the stack code was zipped and uploaded to a bucket in your account

(1) Download asset from S3:

```bash
aws s3 cp s3://<YOUR BUCKET>/code/tutorai-demo.zip .
unzip tutorai-demo.zip
cd tutorai-demo
```

(2) Deploy:

```bash
npm ci
npx cdk deploy
```

Note that you if you haven't bootstrapped the CDK in your region, you will need to run the following command before `npx cdk deploy`:

```bash
npx cdk bootstrap
```
