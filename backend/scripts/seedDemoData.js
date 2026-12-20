/**
 * Demo / test data seed — ADD-ONLY.
 *
 * Inserts a self-contained set of sample users, listings, chats, messages,
 * completed + cancelled deals, reviews, reports and notifications so every
 * dashboard chart and flow has something to show. Dates are spread over the
 * last ~60 days so the 7D / 14D / 30D / 90D slicers all have data.
 *
 * Safety:
 *   • Never updates or deletes any existing document. The only shared state it
 *     touches is the report reference-number counter (same as a real report).
 *   • Everything it creates is tagged so it can be found (and removed later
 *     if you want): user emails end in @seed.xchange.test and listing titles
 *     start with "[SEED]".
 *   • Re-running is a no-op once the seed users exist.
 *
 * Usage (from the project root):
 *   node backend/scripts/seedDemoData.js
 *
 * Sign in as any seed user with the password in SEED_PASSWORD below, e.g.
 *   seller.arjun@seed.xchange.test
 */

require('dotenv').config({ path: require('path').join(__dirname, '../.env') })

const mongoose     = require('mongoose')
const User         = require('../src/Models/User')
const Listing      = require('../src/Models/Listing')
const Chat         = require('../src/Models/Chat')
const Message      = require('../src/Models/Message')
const Review       = require('../src/Models/Review')
const Report       = require('../src/Models/Report')
const Notification = require('../src/Models/Notification')
const { recalculateTrust }        = require('../src/Services/trustEngine')
const { generateReferenceNumber } = require('../src/Utils/referenceNumber')

const SEED_DOMAIN   = '@seed.xchange.test'
const SEED_PASSWORD = 'SeedDemo#2026' // test-only accounts on a fake domain
const DAY = 86_400_000

const daysAgo = (d, hour = 11) => {
  const t = new Date(Date.now() - d * DAY)
  t.setHours(hour, (d * 7) % 60, 0, 0)
  return t
}
const img = (seed) => `https://picsum.photos/seed/xchange-${seed}/800/600`

// Sets timestamps on documents THIS script just created (Mongoose would
// otherwise stamp them all "now"). Raw collection write, seed ids only.
async function backdate(Model, id, createdAt, updatedAt = createdAt) {
  await Model.collection.updateOne({ _id: id }, { $set: { createdAt, updatedAt } })
}

const USERS = [
  { key: 'arjun',  name: 'Arjun Mehta',   role: 'seller', city: 'Ahmedabad', state: 'Gujarat',     phone: '+91 98250 11001', bio: 'Electronics reseller. Every phone is tested before listing.', joined: 58 },
  { key: 'priya',  name: 'Priya Shah',    role: 'seller', city: 'Surat',     state: 'Gujarat',     phone: '+91 98250 11002', bio: 'Moving cities — selling furniture and home goods.', joined: 55 },
  { key: 'rohan',  name: 'Rohan Desai',   role: 'seller', city: 'Vadodara',  state: 'Gujarat',     phone: '+91 98250 11003', bio: 'Bikes and cars, all papers in order.', joined: 50 },
  { key: 'neha',   name: 'Neha Patel',    role: 'buyer',  city: 'Ahmedabad', state: 'Gujarat',     phone: '+91 98250 11004', bio: 'Looking for good deals on gadgets.', joined: 45 },
  { key: 'kabir',  name: 'Kabir Singh',   role: 'buyer',  city: 'Mumbai',    state: 'Maharashtra', phone: '',                bio: '', joined: 30 },
  { key: 'isha',   name: 'Isha Verma',    role: 'buyer',  city: 'Pune',      state: 'Maharashtra', phone: '+91 98250 11006', bio: 'Student, furnishing a new flat.', joined: 12 },
]

const C = {
  mobiles:     { id: 'mobiles',     name: 'Mobiles' },
  electronics: { id: 'electronics', name: 'Electronics' },
  furniture:   { id: 'furniture',   name: 'Furniture' },
  bikes:       { id: 'bikes',       name: 'Bikes' },
  cars:        { id: 'cars',        name: 'Cars' },
}

// deal: 'completed' | 'cancelled' | 'pending' (sold, awaiting confirmation)
const LISTINGS = [
  { s: 'arjun', cat: 'mobiles',     t: 'iPhone 13 128GB Midnight',          p: 38500, cond: 'like_new', a: { brand: 'Apple', ram: '4GB', storage: '128GB', battery: 89 }, d: 52, status: 'sold', buyer: 'neha', deal: 'completed', dealDay: 47, views: 214 },
  { s: 'arjun', cat: 'mobiles',     t: 'Samsung Galaxy S22 8/128',          p: 29999, cond: 'good',     a: { brand: 'Samsung', ram: '8GB', storage: '128GB' }, d: 40, status: 'active', views: 132 },
  { s: 'arjun', cat: 'mobiles',     t: 'OnePlus Nord CE 3 Lite',            p: 14500, cond: 'like_new', a: { brand: 'OnePlus', ram: '8GB', storage: '128GB' }, d: 26, status: 'sold', buyer: 'kabir', deal: 'completed', dealDay: 20, views: 98 },
  { s: 'arjun', cat: 'electronics', t: 'Sony WH-1000XM4 Headphones',        p: 15900, cond: 'good',     a: { brand: 'Sony', condition: 'Good' }, d: 18, status: 'active', views: 77 },
  { s: 'arjun', cat: 'electronics', t: 'Dell 27" 4K Monitor U2720Q',        p: 24000, cond: 'good',     a: { brand: 'Dell', condition: 'Good' }, d: 9,  status: 'sold', buyer: 'isha', deal: 'cancelled', dealDay: 6, views: 41 },
  { s: 'arjun', cat: 'mobiles',     t: 'Redmi Note 12 Pro 256GB',           p: 16999, cond: 'new',      a: { brand: 'Xiaomi', ram: '8GB', storage: '256GB' }, d: 3,  status: 'active', views: 19 },
  { s: 'priya', cat: 'furniture',   t: 'Sheesham Wood 4-Seater Dining Set', p: 18500, cond: 'good',     a: { brand: 'Urban Ladder', type: 'Dining' }, d: 48, status: 'sold', buyer: 'isha', deal: 'completed', dealDay: 10, views: 156 },
  { s: 'priya', cat: 'furniture',   t: 'L-Shaped Fabric Sofa (Grey)',       p: 22000, cond: 'fair',     a: { brand: 'Pepperfry', type: 'Sofa' }, d: 33, status: 'active', views: 103 },
  { s: 'priya', cat: 'furniture',   t: 'Queen Bed with Storage + Mattress', p: 15000, cond: 'good',     a: { brand: 'IKEA', type: 'Bed' }, d: 21, status: 'paused', views: 64 },
  { s: 'priya', cat: 'electronics', t: 'LG 7kg Front Load Washing Machine', p: 13500, cond: 'good',     a: { brand: 'LG', condition: 'Good' }, d: 14, status: 'sold', buyer: 'neha', deal: 'completed', dealDay: 5, views: 88 },
  { s: 'priya', cat: 'furniture',   t: 'Study Table with Bookshelf',        p: 4200,  cond: 'like_new', a: { brand: 'Nilkamal', type: 'Table' }, d: 6,  status: 'active', views: 23 },
  { s: 'priya', cat: 'furniture',   t: 'Set of 4 Cane Chairs',              p: 3600,  cond: 'fair',     a: { brand: 'Local', type: 'Chair' }, d: 1,  status: 'active', views: 4 },
  { s: 'rohan', cat: 'bikes',       t: 'Royal Enfield Classic 350 (2021)',  p: 158000, cond: 'good',    a: { brand: 'Royal Enfield', model: 'Classic 350', fuelType: 'Petrol' }, d: 44, status: 'sold', buyer: 'kabir', deal: 'completed', dealDay: 36, views: 301 },
  { s: 'rohan', cat: 'bikes',       t: 'Honda Activa 6G — single owner',    p: 62000, cond: 'good',     a: { brand: 'Honda', model: 'Activa 6G', fuelType: 'Petrol' }, d: 29, status: 'active', views: 142 },
  { s: 'rohan', cat: 'cars',        t: 'Maruti Swift VXi 2019',             p: 520000, cond: 'good',    a: { brand: 'Maruti Suzuki', model: 'Swift VXi', fuelType: 'Petrol', kmDriven: 41000, transmission: 'Manual' }, d: 24, status: 'sold', buyer: 'neha', deal: 'pending', dealDay: 2, views: 267 },
  { s: 'rohan', cat: 'cars',        t: 'Hyundai Creta SX Diesel 2020',      p: 1150000, cond: 'like_new', a: { brand: 'Hyundai', model: 'Creta SX', fuelType: 'Diesel', kmDriven: 36000, transmission: 'Automatic' }, d: 11, status: 'active', views: 189 },
  { s: 'rohan', cat: 'bikes',       t: 'Ather 450X Electric Scooter',       p: 98000, cond: 'like_new', a: { brand: 'Ather', model: '450X', fuelType: 'Electric' }, d: 4,  status: 'active', views: 37 },
  { s: 'rohan', cat: 'bikes',       t: 'Hero Splendor Plus 2018',           p: 38000, cond: 'fair',     a: { brand: 'Hero', model: 'Splendor Plus', fuelType: 'Petrol' }, d: 0,  status: 'active', views: 2 },
]

const REVIEWS = {
  completed: [
    [5, 'Exactly as described, smooth handover. Would buy again.'],
    [4, 'Good condition, slight delay in meeting but very honest seller.'],
    [5, 'Very responsive and fair. Great experience overall.'],
    [5, 'Item was well packed and in great shape.'],
    [4, 'Fair price, quick deal.'],
  ],
  seller: [
    [5, 'Prompt payment and polite buyer.'],
    [4, 'Came on time, easy to deal with.'],
    [5, 'Smooth transaction, recommended buyer.'],
  ],
}

// ── Phase 2: nationwide listings (for the marketplace map) ────────────────
// Separate marker so it also runs on databases seeded before it existed.
const GEO_SELLERS = [
  { key: 'blr', name: 'Karthik Rao',     city: 'Bengaluru', state: 'Karnataka',      joined: 57 },
  { key: 'del', name: 'Simran Kaur',     city: 'New Delhi', state: 'Delhi',          joined: 54 },
  { key: 'chn', name: 'Lakshmi Iyer',    city: 'Chennai',   state: 'Tamil Nadu',     joined: 49 },
  { key: 'hyd', name: 'Faisal Ahmed',    city: 'Hyderabad', state: 'Telangana',      joined: 46 },
  { key: 'kol', name: 'Ananya Bose',     city: 'Kolkata',   state: 'West Bengal',    joined: 41 },
  { key: 'pun', name: 'Omkar Kulkarni',  city: 'Pune',      state: 'Maharashtra',    joined: 38 },
  { key: 'jai', name: 'Devendra Rathore',city: 'Jaipur',    state: 'Rajasthan',      joined: 35 },
  { key: 'lko', name: 'Aman Srivastava', city: 'Lucknow',   state: 'Uttar Pradesh',  joined: 31 },
  { key: 'koc', name: 'Meera Nair',      city: 'Kochi',     state: 'Kerala',         joined: 27 },
  { key: 'ind', name: 'Rahul Jain',      city: 'Indore',    state: 'Madhya Pradesh', joined: 22 },
  { key: 'chd', name: 'Gurpreet Gill',   city: 'Ludhiana',  state: 'Punjab',         joined: 18 },
  { key: 'bbs', name: 'Sourav Mohanty',  city: 'Bhubaneswar', state: 'Odisha',       joined: 15 },
  { key: 'gau', name: 'Bikash Das',      city: 'Guwahati',  state: 'Assam',          joined: 11 },
  { key: 'goa', name: 'Joanna Fernandes',city: 'Panaji',    state: 'Goa',            joined: 8 },
]
// [sellerKey, category, title, price, condition, attributes, daysAgo, status, buyerKey?, dealDaysAgo?]
const GEO_LISTINGS = [
  ['blr', 'electronics', 'MacBook Air M1 8/256', 58000, 'like_new', { brand: 'Apple', condition: 'Like new' }, 50, 'sold', 'neha', 41],
  ['blr', 'mobiles', 'Pixel 7 128GB Obsidian', 27500, 'good', { brand: 'Google', ram: '8GB', storage: '128GB' }, 33, 'active'],
  ['blr', 'bikes', 'Bajaj Pulsar NS200 2020', 92000, 'good', { brand: 'Bajaj', model: 'NS200', fuelType: 'Petrol' }, 19, 'sold', 'kabir', 9],
  ['blr', 'furniture', 'Ergonomic Office Chair', 6500, 'good', { brand: 'Green Soul', type: 'Chair' }, 4, 'active'],
  ['del', 'cars', 'Honda City ZX CVT 2021', 1090000, 'like_new', { brand: 'Honda', model: 'City ZX', fuelType: 'Petrol', transmission: 'Automatic' }, 47, 'sold', 'isha', 30],
  ['del', 'electronics', 'Samsung 55" 4K Smart TV', 39000, 'good', { brand: 'Samsung', condition: 'Good' }, 25, 'active'],
  ['del', 'mobiles', 'iPhone 14 Pro 256GB', 78000, 'like_new', { brand: 'Apple', ram: '6GB', storage: '256GB' }, 12, 'active'],
  ['chn', 'furniture', 'Teak Wood Wardrobe 3-Door', 21000, 'good', { brand: 'Local', type: 'Wardrobe' }, 44, 'sold', 'neha', 28],
  ['chn', 'electronics', 'Canon EOS 200D II Kit', 41000, 'like_new', { brand: 'Canon', condition: 'Like new' }, 16, 'active'],
  ['hyd', 'mobiles', 'Samsung Galaxy Z Flip 4', 46000, 'good', { brand: 'Samsung', ram: '8GB', storage: '256GB' }, 39, 'sold', 'kabir', 22],
  ['hyd', 'bikes', 'TVS Apache RTR 160 4V', 84000, 'good', { brand: 'TVS', model: 'Apache RTR 160', fuelType: 'Petrol' }, 13, 'active'],
  ['hyd', 'electronics', 'PS5 Disc Edition + 2 pads', 42000, 'like_new', { brand: 'Sony', condition: 'Like new' }, 6, 'active'],
  ['kol', 'furniture', 'Antique Rosewood Armchair', 14500, 'fair', { brand: 'Vintage', type: 'Chair' }, 36, 'sold', 'isha', 17],
  ['kol', 'electronics', 'Kindle Paperwhite 11th Gen', 9500, 'like_new', { brand: 'Amazon', condition: 'Like new' }, 9, 'active'],
  ['pun', 'cars', 'Tata Nexon EV Max 2022', 1450000, 'like_new', { brand: 'Tata', model: 'Nexon EV Max', fuelType: 'Electric', transmission: 'Automatic' }, 34, 'active'],
  ['pun', 'bikes', 'Hero Xpulse 200 4V', 118000, 'good', { brand: 'Hero', model: 'Xpulse 200', fuelType: 'Petrol' }, 21, 'sold', 'neha', 7],
  ['jai', 'furniture', 'Hand-carved Jaipur Coffee Table', 8800, 'good', { brand: 'Artisan', type: 'Table' }, 30, 'active'],
  ['jai', 'cars', 'Mahindra Thar LX 4x4 2021', 1390000, 'good', { brand: 'Mahindra', model: 'Thar LX', fuelType: 'Diesel', transmission: 'Manual' }, 14, 'active'],
  ['lko', 'mobiles', 'Vivo V27 Pro 256GB', 26000, 'like_new', { brand: 'Vivo', ram: '12GB', storage: '256GB' }, 27, 'sold', 'kabir', 15],
  ['lko', 'electronics', 'Voltas 1.5T Split AC', 23500, 'good', { brand: 'Voltas', condition: 'Good' }, 10, 'active'],
  ['koc', 'bikes', 'Royal Enfield Himalayan 2022', 185000, 'like_new', { brand: 'Royal Enfield', model: 'Himalayan', fuelType: 'Petrol' }, 24, 'active'],
  ['koc', 'furniture', 'Cane Swing Chair with Stand', 7200, 'good', { brand: 'Local', type: 'Chair' }, 5, 'active'],
  ['ind', 'electronics', 'HP Victus Gaming Laptop', 61000, 'good', { brand: 'HP', condition: 'Good' }, 20, 'sold', 'isha', 4],
  ['ind', 'mobiles', 'Realme GT Neo 3', 19500, 'good', { brand: 'Realme', ram: '8GB', storage: '128GB' }, 7, 'active'],
  ['chd', 'cars', 'Toyota Innova Crysta 2019', 1650000, 'good', { brand: 'Toyota', model: 'Innova Crysta', fuelType: 'Diesel', transmission: 'Manual' }, 17, 'active'],
  ['bbs', 'electronics', 'Whirlpool 265L Refrigerator', 14000, 'good', { brand: 'Whirlpool', condition: 'Good' }, 13, 'active'],
  ['gau', 'bikes', 'Yamaha FZ-S V3 2021', 78000, 'good', { brand: 'Yamaha', model: 'FZ-S V3', fuelType: 'Petrol' }, 9, 'active'],
  ['goa', 'furniture', 'Portuguese-style Dining Chairs (6)', 18000, 'fair', { brand: 'Vintage', type: 'Chair' }, 3, 'active'],
]

async function seedGeo() {
  if (await User.exists({ email: `seller.blr${SEED_DOMAIN}` })) {
    console.log('Nationwide seed listings already present — nothing to do.')
    return
  }
  const buyers = {}
  for (const k of ['neha', 'kabir', 'isha']) buyers[k] = await User.findOne({ email: `buyer.${k}${SEED_DOMAIN}` })
  if (!buyers.neha) throw new Error('Run the base seed first (buyer accounts missing)')

  const sellers = {}
  for (const s of GEO_SELLERS) {
    const user = await User.create({
      name: s.name, email: `seller.${s.key}${SEED_DOMAIN}`, password: SEED_PASSWORD, role: 'seller',
      location: `${s.city}, ${s.state}`, bio: `Selling in ${s.city}.`, emailVerified: true,
    })
    await backdate(User, user._id, daysAgo(s.joined, 9))
    sellers[s.key] = { doc: user, def: s }
  }

  let chats = 0, msgs = 0, deals = 0, reviews = 0
  for (const [i, [sk, cat, title, price, cond, attrs, d, status, bk, dealDay]] of GEO_LISTINGS.entries()) {
    const seller = sellers[sk]
    const createdAt = daysAgo(d, 9 + (i % 10))
    const listing = await Listing.create({
      title: `[SEED] ${title}`,
      description: `${title}. Demo listing generated for testing the Xchange dashboards — pickup in ${seller.def.city}.`,
      category: C[cat], condition: cond, price: { amount: price, negotiable: i % 2 === 0 },
      images: [img(`geo-${i}-a`), img(`geo-${i}-b`)],
      seller: seller.doc._id,
      location: { city: seller.def.city, state: seller.def.state, area: '' },
      attributes: attrs, status, viewsCount: 20 + ((i * 37) % 180), favoritesCount: i % 5,
    })

    const buyer = buyers[bk ?? ['neha', 'kabir', 'isha'][i % 3]]
    if (d > 1) {
      const ids = [String(buyer._id), String(seller.doc._id)].sort()
      const chat = await Chat.create({ listing: listing._id, participants: [buyer._id, seller.doc._id], chatKey: `${listing._id}:${ids.join(':')}` })
      chats++
      const start = new Date(createdAt.getTime() + 6 * 3_600_000)
      const lines = [[buyer, `Hi, is the ${title} still available?`], [seller.doc, 'Yes it is! Feel free to ask anything.'], [buyer, 'Great — what is the best price?']]
      let last, lastAt
      for (const [k, [who, text]] of lines.entries()) {
        lastAt = new Date(Math.min(start.getTime() + k * 40 * 60_000, Date.now() - 60_000))
        last = await Message.create({ chat: chat._id, sender: who._id, text })
        await backdate(Message, last._id, lastAt)
        msgs++
      }
      await Chat.collection.updateOne({ _id: chat._id }, { $set: { lastMessage: { text: last.text, sender: last.sender, createdAt: lastAt }, createdAt: start, updatedAt: lastAt } })
    }

    if (status === 'sold' && bk) {
      const at = daysAgo(dealDay, 17)
      listing.transaction = { buyer: buyer._id, sellerConfirmed: true, buyerConfirmed: true, completedAt: at }
      await listing.save()
      await User.updateOne({ _id: seller.doc._id }, { $inc: { completedDeals: 1 } })
      await User.updateOne({ _id: buyer._id }, { $inc: { completedDeals: 1 } })
      deals++
      const review = await Review.create({
        reviewer: buyer._id, reviewee: seller.doc._id, listing: listing._id,
        rating: [5, 4, 5, 5, 3][i % 5], comment: ['Smooth deal, as described.', 'Good item, friendly seller.', 'Would buy again!', 'Quick and honest.', 'Okay overall, minor wear not mentioned.'][i % 5], role: 'buyer',
      })
      await backdate(Review, review._id, daysAgo(Math.max(dealDay - 1, 0), 19))
      reviews++
    }
    await backdate(Listing, listing._id, createdAt, status === 'sold' && bk ? daysAgo(dealDay, 17) : createdAt)
  }
  for (const { doc } of Object.values(sellers)) await recalculateTrust(doc._id, { trigger: 'recalculation' }).catch(() => {})
  for (const b of Object.values(buyers)) await recalculateTrust(b._id, { trigger: 'recalculation' }).catch(() => {})
  console.log(`+ nationwide: ${GEO_SELLERS.length} sellers, ${GEO_LISTINGS.length} listings, ${chats} chats, ${msgs} messages, ${deals} deals, ${reviews} reviews`)
}

async function main() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set in backend/.env')
  await mongoose.connect(process.env.MONGO_URI)
  console.log('MongoDB connected.')

  const already = await User.countDocuments({ email: { $regex: `${SEED_DOMAIN.replace(/\./g, '\\.')}$` } })
  if (already > 0) {
    console.log(`Base seed data already present (${already} seed users).`)
    await seedGeo()
    return
  }

  // ── Users ────────────────────────────────────────────────────────────────
  const u = {}
  for (const def of USERS) {
    const user = await User.create({
      name: def.name,
      email: `${def.role}.${def.key}${SEED_DOMAIN}`,
      password: SEED_PASSWORD,
      role: def.role,
      phone: def.phone,
      phoneVerified: !!def.phone && def.key !== 'kabir',
      bio: def.bio,
      location: `${def.city}, ${def.state}`,
      emailVerified: true,
    })
    await backdate(User, user._id, daysAgo(def.joined, 9))
    u[def.key] = { doc: user, def }
  }
  console.log(`+ ${USERS.length} users`)

  // ── Listings, chats, messages, deals ─────────────────────────────────────
  const counts = { listings: 0, chats: 0, messages: 0, reviews: 0 }
  const dealTally = {} // userId -> { completed, buyerCancelled, sellerCancelled }
  const tally = (id) => (dealTally[id] ??= { completed: 0, buyerCancelled: 0, sellerCancelled: 0 })
  const created = []

  for (const [i, L] of LISTINGS.entries()) {
    const seller = u[L.s]
    const createdAt = daysAgo(L.d, 10 + (i % 8))
    const listing = await Listing.create({
      title: `[SEED] ${L.t}`,
      description: `${L.t}. Demo listing generated for testing the Xchange dashboards — ` +
        `condition ${L.cond.replace('_', ' ')}, available for pickup in ${seller.def.city}.`,
      category: C[L.cat],
      condition: L.cond,
      price: { amount: L.p, negotiable: i % 3 === 0 },
      images: [img(`${i}-a`), img(`${i}-b`)],
      seller: seller.doc._id,
      location: { city: seller.def.city, state: seller.def.state, area: '' },
      attributes: L.a,
      status: L.status,
      viewsCount: L.views,
      favoritesCount: Math.floor(L.views / 40),
    })
    counts.listings++
    created.push({ listing, L })

    // Interested buyers: the eventual buyer plus one or two others
    const others = ['neha', 'kabir', 'isha'].filter((b) => b !== L.buyer)
    const chatters = [...new Set([L.buyer, ...others.slice(0, 1 + (i % 2))].filter(Boolean))]
      .slice(0, L.d < 2 ? 1 : 3)

    for (const [j, b] of chatters.entries()) {
      const buyer = u[b]
      const ids = [String(buyer.doc._id), String(seller.doc._id)].sort()
      const chatStart = new Date(Math.min(createdAt.getTime() + (j + 1) * 3_600_000 * 5, Date.now() - 60_000))
      const chat = await Chat.create({
        listing: listing._id,
        participants: [buyer.doc._id, seller.doc._id],
        chatKey: `${listing._id}:${ids.join(':')}`,
      })
      counts.chats++

      const script = [
        [buyer, `Hi! Is the ${L.t} still available?`],
        [seller, 'Yes, it is. Happy to answer any questions.'],
        [buyer, L.p > 50000 ? 'Is the price negotiable? And are all papers available?' : 'Any scratches or issues I should know about?'],
        [seller, L.p > 50000 ? 'Slightly negotiable for a serious buyer. All papers are ready.' : 'No issues — photos show the real condition.'],
      ]
      if (b === L.buyer) script.push([buyer, 'Great, can we meet this weekend?'], [seller, 'Sure, Saturday 11am works.'])

      let last, lastAt
      for (const [k, [who, text]] of script.entries()) {
        const at = new Date(Math.min(chatStart.getTime() + k * 25 * 60_000, Date.now() - 30_000))
        last = await Message.create({ chat: chat._id, sender: who.doc._id, text })
        await backdate(Message, last._id, at)
        lastAt = at // (createdAt is immutable on the Mongoose doc)
        counts.messages++
      }
      await Chat.collection.updateOne(
        { _id: chat._id },
        { $set: { lastMessage: { text: last.text, sender: last.sender, createdAt: lastAt }, createdAt: chatStart, updatedAt: lastAt } }
      )
    }

    // Transaction state
    if (L.status === 'sold' && L.buyer) {
      const buyerId = u[L.buyer].doc._id
      const at = daysAgo(L.dealDay, 16)
      const tx = { buyer: buyerId, sellerConfirmed: true, buyerConfirmed: false, completedAt: null }
      if (L.deal === 'completed') {
        Object.assign(tx, { buyerConfirmed: true, completedAt: at })
        tally(String(seller.doc._id)).completed++
        tally(String(buyerId)).completed++
      }
      if (L.deal === 'cancelled') {
        Object.assign(tx, { sellerConfirmed: false, cancelled: true, cancelledAt: at, cancelledBy: buyerId, cancellationReason: 'Found a closer option' })
        tally(String(buyerId)).buyerCancelled++
      }
      listing.transaction = tx
      // A cancelled deal returns the listing to paused (same as the real flow)
      if (L.deal === 'cancelled') listing.status = 'paused'
      await listing.save()
    }
    await backdate(Listing, listing._id, createdAt, L.deal ? daysAgo(L.dealDay, 16) : createdAt)
  }
  console.log(`+ ${counts.listings} listings, ${counts.chats} chats, ${counts.messages} messages`)

  // Deal counters used by completion rate / trust
  for (const [id, t] of Object.entries(dealTally)) {
    await User.updateOne({ _id: id }, { $inc: {
      completedDeals: t.completed, buyerCancelledDeals: t.buyerCancelled, sellerCancelledDeals: t.sellerCancelled,
    } })
  }

  // ── Reviews (both directions on most completed deals) ────────────────────
  let rb = 0, rs = 0
  for (const { listing, L } of created) {
    if (L.deal !== 'completed') continue
    const at = daysAgo(Math.max(L.dealDay - 1, 0), 18)
    const [r1, c1] = REVIEWS.completed[rb++ % REVIEWS.completed.length]
    const byBuyer = await Review.create({
      reviewer: u[L.buyer].doc._id, reviewee: u[L.s].doc._id, listing: listing._id, rating: r1, comment: c1, role: 'buyer',
    })
    await backdate(Review, byBuyer._id, at)
    counts.reviews++
    if (rs < REVIEWS.seller.length) {
      const [r2, c2] = REVIEWS.seller[rs++]
      const bySeller = await Review.create({
        reviewer: u[L.s].doc._id, reviewee: u[L.buyer].doc._id, listing: listing._id, rating: r2, comment: c2, role: 'seller',
      })
      await backdate(Review, bySeller._id, at)
      counts.reviews++
    }
  }
  console.log(`+ ${counts.reviews} reviews`)

  // ── Reports (one per open status, plus a closed one) ─────────────────────
  const reportDefs = [
    { type: 'listing', by: 'kabir', target: created[7], reason: 'misleading_description', status: 'submitted', priority: 'medium', d: 2,
      text: 'The sofa photos look much newer than the condition described in the chat. Seller said there are stains not shown.' },
    { type: 'listing', by: 'isha',  target: created[15], reason: 'scam_fraud', status: 'in_review', priority: 'high', d: 6,
      text: 'Seller asked for a full advance payment over UPI before showing the car. This looks like a common scam pattern.' },
    { type: 'user',    by: 'neha',  user: 'rohan', reason: 'no_show', status: 'waiting_for_evidence', priority: 'low', d: 9,
      text: 'Agreed to meet on Saturday to see the bike, I travelled 20km and the seller never showed up or replied after that.' },
    { type: 'listing', by: 'neha',  target: created[1], reason: 'duplicate_listing', status: 'dismissed', priority: 'low', d: 15,
      text: 'I think I saw this same Galaxy S22 posted twice under two different prices on the marketplace last week.' },
  ]
  for (const R of reportDefs) {
    const reporter = u[R.by].doc
    const listing = R.target?.listing ?? null
    const reportedUser = R.type === 'listing' ? listing.seller : u[R.user].doc._id
    const at = daysAgo(R.d, 13)
    const timeline = [{ action: 'submitted', by: reporter._id, at }]
    const report = await Report.create({
      reportType: R.type,
      listing: listing?._id ?? null,
      reportedUser,
      reporter: reporter._id,
      reason: R.reason,
      description: R.text,
      attachments: [{ url: img(`evidence-${R.d}`), fileName: 'screenshot.jpg', mimeType: 'image/jpeg', size: 182_000 }],
      priority: R.priority,
      status: R.status,
      referenceNumber: await generateReferenceNumber(),
      timeline,
      ...(R.status === 'dismissed' ? { resolution: 'Not a duplicate — the seller relisted after editing the price.', resolvedAt: new Date(at.getTime() + DAY) } : {}),
    })
    await backdate(Report, report._id, at)
    await User.updateOne({ _id: reporter._id }, { $inc: {
      'reporterStats.totalReports': 1,
      ...(R.status === 'dismissed' ? { 'reporterStats.dismissedReports': 1 } : { 'reporterStats.pendingReports': 1 }),
    } })
    await User.updateOne({ _id: reportedUser }, { $inc: { 'reportedStats.reportsReceived': 1 } })
    if (listing) await Listing.updateOne({ _id: listing._id }, { $inc: { reportsCount: 1 } })
  }
  console.log(`+ ${reportDefs.length} reports`)

  // ── Notifications ────────────────────────────────────────────────────────
  const notes = [
    ['arjun', 'message', 'New Message', 'Neha: Is the Redmi Note 12 Pro still available?', '/dashboard/messages'],
    ['priya', 'save',    'Listing saved', 'Someone saved your Study Table with Bookshelf.', '/dashboard/listings'],
    ['rohan', 'system',  'Deal awaiting confirmation', 'Neha has not yet confirmed the Swift VXi deal.', '/dashboard/listings'],
    ['neha',  'listing', 'Price drop', 'A listing you viewed was updated.', '/listings'],
  ]
  for (const [k, type, title, message, link] of notes) {
    await Notification.create({ user: u[k].doc._id, type, title, message, link })
  }
  console.log(`+ ${notes.length} notifications`)

  // ── Trust scores for seed users ──────────────────────────────────────────
  for (const { doc } of Object.values(u)) {
    await recalculateTrust(doc._id, { trigger: 'recalculation' }).catch((e) => console.warn('trust:', e.message))
  }
  console.log('Trust recalculated for seed users.')
  await seedGeo()
  console.log(`\nDone. Sign in with any ${SEED_DOMAIN} account (password: see SEED_PASSWORD in this script).`)
}

main()
  .catch((err) => { console.error('Seed failed:', err); process.exitCode = 1 })
  .finally(() => mongoose.disconnect())
