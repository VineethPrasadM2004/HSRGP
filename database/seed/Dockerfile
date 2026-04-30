FROM node:20-alpine
WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci

# Copy TypeScript config and source
COPY tsconfig.json ./
COPY seed.ts ./

# Build to dist/
RUN npm run build

# Run compiled seed script
CMD ["node", "dist/seed.js"]

