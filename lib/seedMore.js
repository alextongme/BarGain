// More sellers and listings around New York, so the demo marketplace looks
// like people use it. Runs on every boot after the demo seed, because the
// in-memory store starts empty each time. It only ever adds: a seller who
// already has listings is left as they are.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { DEMO_USERNAME } = require('./seed');

const SALT_ROUNDS = 10;
const HOUR = 60 * 60 * 1000;

// Listing photos are Unsplash links, so no image files go into the repo.
const photo = id => `https://images.unsplash.com/photo-${id}?w=800&q=70&auto=format&fit=crop`;

// `watchers` are the usernames that have saved the listing (its "watching"
// count). Each one gets the listing in their own favorites too.
const SELLERS = [
  {
    name: 'Maya R.',
    username: 'maya_r',
    tel: '555-0101',
    listings: [
      {
        title: 'Green Velvet Sofa, 3-Seater',
        price: 450,
        description: 'Emerald velvet three-seater, about 84 inches wide. No tears or stains and the cushions are still firm. Moving out of state, so it needs to go by the end of the month. Pickup only; the legs come off to fit through a standard doorway.',
        category: 'home',
        latitude: 40.7158,
        longitude: -73.9592,
        image: '1555041469-a586c61ea9bc',
        hoursAgo: 5,
        watchers: ['priya.k', 'sofia.l', 'demo'],
      },
      {
        title: 'Vinyl Record Collection (about 60 LPs)',
        price: 200,
        description: 'Mostly 70s and 80s rock, soul and jazz, plus a few newer pressings. Some sleeves show wear but the records play clean. Selling as one lot. Happy to let you flip through them first.',
        category: 'media',
        latitude: 40.7121,
        longitude: -73.9541,
        image: '1461360228754-6e81c478b882',
        hoursAgo: 52,
        watchers: ['ben_w', 'kwame_a'],
      },
      {
        title: 'Polaroid OneStep 2 Instant Camera',
        price: 70,
        description: 'White Polaroid instant camera. Tested with a fresh pack last week and everything works. Film not included.',
        category: 'electronics',
        latitude: 40.7175,
        longitude: -73.9553,
        image: '1526170375885-4d8ecf77b99f',
        hoursAgo: 140,
        watchers: ['sofia.l'],
      },
      {
        title: 'Succulent in Mint Ceramic Pot',
        price: 12,
        description: 'Healthy spiky succulent in a mint ceramic planter. Needs almost no care: a bright window and water every two weeks.',
        category: 'home',
        latitude: 40.7132,
        longitude: -73.9608,
        image: '1485955900006-10f4d324d411',
        hoursAgo: 310,
        watchers: [],
      },
    ],
  },
  {
    name: 'Javier T.',
    username: 'jtorres',
    tel: '555-0102',
    listings: [
      {
        title: '2016 Ford Mustang GT',
        price: 21500,
        description: 'Black Mustang GT, 5.0 V8, manual. 48k miles, clean title, garage kept, new tires this spring. Test drives with proof of license.',
        category: 'cars',
        latitude: 40.7660,
        longitude: -73.9208,
        image: '1494976388531-d1058494cdd8',
        hoursAgo: 30,
        watchers: ['ben_w'],
      },
      {
        title: 'Cruiser Motorcycle, 2015',
        price: 4800,
        description: 'Black cruiser, about 11k miles. Runs strong, serviced in the fall, comes with two helmets. Title in hand.',
        category: 'cars',
        latitude: 40.7629,
        longitude: -73.9261,
        image: '1558981806-ec527fa84c39',
        hoursAgo: 96,
        watchers: ['kwame_a', 'maya_r'],
      },
      {
        title: 'Outdoor Basketball, Size 7',
        price: 15,
        description: 'Official-size outdoor ball with plenty of grip left. Used for one season at the park.',
        category: 'sports',
        latitude: 40.7671,
        longitude: -73.9249,
        image: '1519861531473-9200262188bf',
        hoursAgo: 260,
        watchers: [],
      },
      {
        title: 'PlayStation 5 Disc Edition',
        price: 380,
        description: 'PS5 disc edition with one controller and all the cables. Factory reset and ready to go. No games included.',
        category: 'sports',
        latitude: 40.7618,
        longitude: -73.9219,
        image: '1606813907291-d86efa9b94db',
        hoursAgo: 8,
        watchers: ['sofia.l', 'priya.k', 'kwame_a'],
      },
    ],
  },
  {
    name: 'Priya K.',
    username: 'priya.k',
    tel: '555-0103',
    listings: [
      {
        title: 'Black Leather Moto Jacket',
        price: 120,
        description: "Genuine leather moto jacket, women's medium. Worn a handful of times. All zippers work and the lining is intact.",
        category: 'fashion',
        latitude: 40.6734,
        longitude: -73.9801,
        image: '1551028719-00167b16eac5',
        hoursAgo: 20,
        watchers: ['maya_r', 'sofia.l'],
      },
      {
        title: 'Teal Suede Brogues, Size 9',
        price: 45,
        description: "Men's teal suede wingtips, US size 9. Worn twice, too narrow for me. The soles look new.",
        category: 'fashion',
        latitude: 40.6708,
        longitude: -73.9756,
        image: '1560343090-f0409e92791a',
        hoursAgo: 180,
        watchers: [],
      },
      {
        title: 'Stack of Startup and Business Books',
        price: 30,
        description: 'Paperbacks including Zero to One and The Obstacle Is the Way. A few have light pencil notes. Selling them together.',
        category: 'media',
        latitude: 40.6745,
        longitude: -73.9769,
        image: '1512820790803-83ca734da794',
        hoursAgo: 75,
        watchers: ['ben_w'],
      },
      {
        title: 'Milk and Honey (Paperback)',
        price: 6,
        description: "Rupi Kaur's poetry collection, paperback, like new. Porch pickup.",
        category: 'media',
        latitude: 40.6699,
        longitude: -73.9790,
        image: '1544947950-fa07a98d237f',
        hoursAgo: 400,
        watchers: ['maya_r'],
      },
    ],
  },
  {
    name: 'Ben W.',
    username: 'ben_w',
    tel: '555-0104',
    listings: [
      {
        title: 'Sony Mirrorless Camera + 2 Lenses',
        price: 650,
        description: 'Sony mirrorless body with the kit zoom and a 50mm prime. Around 9k shutter count, clean sensor. Includes battery, charger and strap.',
        category: 'electronics',
        latitude: 40.7885,
        longitude: -73.9732,
        image: '1516035069371-29a1b244cc32',
        hoursAgo: 14,
        watchers: ['maya_r', 'kwame_a', 'demo'],
      },
      {
        title: '55" 4K Smart TV',
        price: 280,
        description: 'About three years old. Netflix, YouTube and the rest are built in. Remote and stand included; I can add the wall mount for $20.',
        category: 'electronics',
        latitude: 40.7856,
        longitude: -73.9771,
        image: '1593359677879-a4bb92f829d1',
        hoursAgo: 120,
        watchers: ['jtorres'],
      },
      {
        title: 'JBL Flip Bluetooth Speaker',
        price: 60,
        description: 'Black, waterproof, and the battery still lasts most of a day. Charging cable included.',
        category: 'electronics',
        latitude: 40.7899,
        longitude: -73.9760,
        image: '1608043152269-423dbba4e7e1',
        hoursAgo: 220,
        watchers: ['priya.k'],
      },
      {
        title: 'Steel Road Bike, 54cm',
        price: 350,
        description: 'Lugged steel frame, 54cm, fits riders about 5\'7" to 5\'10". New brake pads and bar tape. Great for commuting on the Hudson River Greenway.',
        category: 'sports',
        latitude: 40.7843,
        longitude: -73.9745,
        image: '1485965120184-e220f721d03e',
        hoursAgo: 3,
        watchers: ['jtorres', 'sofia.l', 'kwame_a', 'demo'],
      },
    ],
  },
  {
    name: 'Sofia L.',
    username: 'sofia.l',
    tel: '555-0105',
    listings: [
      {
        title: 'White Minimalist Watch',
        price: 40,
        description: 'White silicone strap with a matte face. A gift I never wore; it still has the protective film on.',
        category: 'fashion',
        latitude: 40.7461,
        longitude: -73.9502,
        image: '1523275335684-37898b6baf30',
        hoursAgo: 330,
        watchers: [],
      },
      {
        title: 'Mustard Yellow Armchair',
        price: 180,
        description: 'Mid-century style armchair in mustard fabric with oak legs. A comfortable reading chair from a home with no pets and no smoking.',
        category: 'home',
        latitude: 40.7433,
        longitude: -73.9470,
        image: '1586023492125-27b2c045efd7',
        hoursAgo: 44,
        watchers: ['maya_r', 'priya.k'],
      },
      {
        title: 'Apple Watch Series 4, 44mm',
        price: 120,
        description: 'Space gray, GPS, battery health 86%. Comes with the black sport band and the charger.',
        category: 'electronics',
        latitude: 40.7470,
        longitude: -73.9466,
        image: '1546868871-7041f2a55e12',
        hoursAgo: 160,
        watchers: ['jtorres'],
      },
      {
        title: 'Over-Ear Wireless Headphones',
        price: 85,
        description: 'Black Bluetooth headphones with noise cancelling, about 20 hours per charge. Case and cable included.',
        category: 'electronics',
        latitude: 40.7425,
        longitude: -73.9498,
        image: '1505740420928-5e560c06d30e',
        hoursAgo: 26,
        watchers: ['ben_w', 'demo'],
      },
    ],
  },
  {
    name: 'Kwame A.',
    username: 'kwame_a',
    tel: '555-0106',
    listings: [
      {
        title: 'Acoustic Guitar with Soft Case',
        price: 140,
        description: 'Full-size dreadnought with a solid spruce top. Just restrung and it stays in tune. Soft case included.',
        category: 'media',
        latitude: 40.8131,
        longitude: -73.9441,
        image: '1510915361894-db8b60106cb1',
        hoursAgo: 66,
        watchers: ['maya_r', 'jtorres'],
      },
      {
        title: "Red Nike Running Shoes, Men's 10",
        price: 55,
        description: "Nike Flyknit runners in red, men's US 10. About a month on a treadmill and no outdoor wear.",
        category: 'fashion',
        latitude: 40.8102,
        longitude: -73.9487,
        image: '1542291026-7eec264c27ff',
        hoursAgo: 200,
        watchers: ['ben_w'],
      },
      {
        title: 'Black Dining Chairs (set of 4)',
        price: 160,
        description: 'Molded black seats on beech legs. Sturdy and easy to wipe clean. Selling all four together.',
        category: 'home',
        latitude: 40.8145,
        longitude: -73.9472,
        image: '1592078615290-033ee584e267',
        hoursAgo: 110,
        watchers: ['sofia.l'],
      },
      {
        title: 'iPhone X, 64GB, Unlocked',
        price: 160,
        description: 'Works on any carrier. Battery health 81%, no cracks, always kept in a case. Includes a charging cable.',
        category: 'electronics',
        latitude: 40.8090,
        longitude: -73.9452,
        image: '1510557880182-3d4d3cba35a5',
        hoursAgo: 38,
        watchers: ['priya.k'],
      },
    ],
  },
];

const sellerEmail = seller => `${seller.username}@example.com`;

async function ensureMoreSellers(db) {
  const users = db.collection('users');
  const listings = db.collection('listings');

  // Create every seller first, so each listing's watchers exist by the time
  // their favorites are updated below.
  const sellerIds = {};
  for (const seller of SELLERS) {
    let user = await users.findOne({ username: seller.username });
    if (!user) {
      const result = await users.insertOne({
        name: seller.name,
        username: seller.username,
        email: sellerEmail(seller),
        tel: seller.tel,
        // A random password that is never kept, so nobody can sign in as a seeded seller.
        password: bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), SALT_ROUNDS),
        favoriteListings: [],
      });
      user = await users.findOne({ _id: result.insertedId });
    }
    // A real account that took one of these usernames is not ours to fill.
    if (user.email === sellerEmail(seller)) sellerIds[seller.username] = String(user._id);
  }

  for (const seller of SELLERS) {
    const sellerId = sellerIds[seller.username];
    if (!sellerId) continue;
    if (await listings.countDocuments({ sellerId }) > 0) continue;

    for (const listing of seller.listings) {
      const watchers = listing.watchers.filter(w => w === DEMO_USERNAME || sellerIds[w]);
      const { insertedId } = await listings.insertOne({
        sellerId,
        username: seller.username,
        title: listing.title,
        price: listing.price,
        quantity: 1,
        description: listing.description,
        category: listing.category,
        latitude: listing.latitude,
        longitude: listing.longitude,
        email: sellerEmail(seller),
        tel: seller.tel,
        images: [photo(listing.image)],
        favoriteUsers: watchers,
        createdAt: new Date(Date.now() - listing.hoursAgo * HOUR),
      });
      for (const watcher of watchers) {
        await users.updateOne(
          { username: watcher },
          { $addToSet: { favoriteListings: String(insertedId) } }
        );
      }
    }
  }
}

module.exports = { ensureMoreSellers, SELLERS };
