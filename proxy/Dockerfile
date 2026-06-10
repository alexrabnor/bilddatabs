FROM node:20-slim
# sharp needs libvips; node:20-slim works with prebuilt binaries
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY src ./src
COPY public ./public
EXPOSE 3011
CMD ["node", "src/index.js"]
