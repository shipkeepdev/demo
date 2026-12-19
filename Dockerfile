FROM node:24-alpine
WORKDIR /app
COPY package.json server.js release.json ./
COPY public ./public
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.js"]
