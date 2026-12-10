# BarGain
[![CI](https://github.com/alextongme/BarGain/actions/workflows/ci.yml/badge.svg)](https://github.com/alextongme/BarGain/actions/workflows/ci.yml)

## Live Demo
**https://bargain.onrender.com/**

Click the **or try a demo account** button to sign in as the demo user, browse the map and post or edit listings. It runs on Render's free plan, so the first load after a quiet spell takes about half a minute while the server wakes up.

The listings are sample data: seven made-up sellers around New York, with photos from [Unsplash](https://unsplash.com).

![BarGain's browse page: listing cards on the left, and on the right a map with each listing's price on it](./docs/screenshot.jpg)

## Introduction
![alt text](wireframes/bargain.png)
### 'The only bar that doesn't sell alcohol.'
My very first full-stack application. Buy and sell items from thousands of users all geolocated around you. Below is a readme.md file with explanations of the technologies used, the approach taken, installation instructions, unsolved problems, etc. 

## User Story
- Search for active listings in the search bar which will pull up a map that centers around you. 
- You have the option of "watching" items that are currently active, to see if their prices changes or any item details change.
- Or, if you prefer to sell something, click on the "BarSell" tab. 
- Fill out the new listing form. 
- Your new listing will show on the all listings page, the search listings page, and your personal account page. 
- You also have the option to edit or delete your listing if you should need to change it via your personal account page.
- Buy and sell away!

## Approach Taken
Started by learning and experimenting with Google Maps API manipulation. Then, I implemented the users signup/login forms courtesy of [Bobby King](https://github.com/gittheking) at General Assembly.

### Technologies Used
This is version 2. The 2016 original used EJS templates, jQuery and the Google Maps API; [REVAMP.md](./REVAMP.md) covers the rebuild.

- Node.js and Express 4, serving a JSON REST API under `/api`
- MongoDB 7 (native driver), with an in-memory fallback so the demo still works when no database is reachable
- express-session and bcryptjs for login
- Vanilla HTML, CSS and JavaScript single-page front end
- Leaflet with OpenStreetMap tiles (no API key needed)
- Hosted on Render

### Run it locally
```bash
npm install
npm start
```
Then open http://localhost:3000. Set `MONGODB_URI` (and optionally `DB_NAME`) to use a real MongoDB; without it the app uses the in-memory store with the demo listings. Outside local testing, also set `SESSION_SECRET` to a long random string.

### Tests
```bash
npm test
```
The tests use Node's built-in test runner and need no database or network. They cover the in-memory store's query and update operators, the demo seed, and the `/api` routes over HTTP: signup, login and logout, search, creating listings, seller-only edit and delete, favorites, and bad input (refused with a 4xx, nothing saved). GitHub Actions runs them on every push and pull request.

### License
[MIT](./LICENSE)

### Unsolved Problems/Future Work (from the 2016 version)
Finish CSS styling.
Adjust users' ability to see favorites on their account page.
Add abilities to upload pictures of items.

### Wireframes
#### Title Page
![alt text](wireframes/1.png)
#### Login Page
![alt text](wireframes/2.png)
#### Signup Page
![alt text](wireframes/3.png)
#### Deciding Page
![alt text](wireframes/4.png)
#### All Listings Page w/ Google Map Markers
![alt text](wireframes/5.png)
#### New Listing Page
![alt text](wireframes/6.png)
#### Search Results Page
![alt text](wireframes/7.png)
