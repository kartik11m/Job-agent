FROM mcr.microsoft.com/playwright:v1.50.1-jammy

WORKDIR /app

# Copy root workspace configs if any or package configs
COPY package.json ./

# Install dependencies inside container
RUN npm install

# Copy source files
COPY tsconfig.json ./
COPY src ./src

# Build TypeScript to JavaScript
RUN npm run build

ENV NODE_ENV=production
ENV REDIS_URL=redis://redis:6379/0
ENV API_INTERNAL_URL=http://api:8000

CMD ["npm", "start"]
