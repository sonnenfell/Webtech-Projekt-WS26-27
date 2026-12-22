# Stufe 1: Expo-Web-Ansicht exportieren (EXPO_PUBLIC_API_URL wird zur Build-Zeit eingebettet)
FROM node:26-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG EXPO_PUBLIC_API_URL=http://localhost:3001
ENV EXPO_PUBLIC_API_URL=${EXPO_PUBLIC_API_URL}

RUN npx expo export --platform web

# Stufe 2: Statischen Export schlank, ohne Expo-CLI-Build-Abhängigkeiten, über nginx auf Port 8081 ausliefern
FROM nginx:stable-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8081
