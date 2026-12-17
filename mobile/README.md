# Application mobile « Ménage »

Expo (React Native). Affiche les interventions à faire d'un hôtel et permet de les terminer.

## Lancer

Le projet principal doit tourner (`npm run dev` à la racine), puis :

```
cd mobile
npm install
npm run web      # dans le navigateur, le plus simple pour une démo
npm start        # sur un téléphone, avec l'application Expo Go et le QR code
```

Téléphone et ordinateur doivent être sur le même Wi-Fi. **Avec WSL**, le téléphone ne voit en général pas l'ordinateur : lancer `npx expo start --tunnel`.

## Comment l'appli joint l'API

Elle passe par le serveur Expo, qui relaie **uniquement** les routes du ménage (voir `metro.config.js`). Pour une API à une autre adresse : `API_URL=http://… npm start`.
