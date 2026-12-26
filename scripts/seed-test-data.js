require("dotenv").config();
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

const complaints = [
  {
    id: "test-water-1",
    title: "No water since Fajr",
    category: "Water",
    location: "Block B, 2nd floor",
    residentName: "Sana Tariq",
    description: "We've had no water since early morning. The kids left for school without a proper wash and the tank seems empty. Can someone please check the motor today?"
  },
  {
    id: "test-water-2",
    title: "Pipe leaking near parking",
    category: "Water",
    location: "Basement parking, near pillar 4",
    residentName: "Bilal Ahmed",
    description: "A pipe has been dripping for three days and now there's a puddle under two cars. It's getting slippery and a lot of water is being wasted."
  },
  {
    id: "test-electricity-1",
    title: "Power trips every evening",
    category: "Electricity",
    location: "Block C, flats 301 to 306",
    residentName: "Farah Naveed",
    description: "Every evening around 8 the breaker trips and our whole floor goes dark. It has happened four times this week. My father uses a nebulizer, so this is a real worry for us."
  },
  {
    id: "test-electricity-2",
    title: "Exposed wires by the stairs",
    category: "Electricity",
    location: "Block A, ground floor staircase",
    residentName: "Usman Ghani",
    description: "The switchboard cover is broken and wires are hanging out. Small children play right there. Please fix it urgently before someone touches it."
  },
  {
    id: "test-sanitation-1",
    title: "Garbage not collected",
    category: "Sanitation",
    location: "Street 3, corner bin",
    residentName: "Rabia Khalid",
    description: "Nobody has emptied the bin since Monday. The smell is coming into our house and stray cats are spreading the bags all over the road."
  },
  {
    id: "test-sanitation-2",
    title: "Blocked drain after rain",
    category: "Sanitation",
    location: "Main gate entrance",
    residentName: "Hamid Raza",
    description: "The drain is choked and dirty water is still standing two days after the rain. We have to walk on bricks to get out."
  },
  {
    id: "test-roads-1",
    title: "Big pothole near the park",
    category: "Roads",
    location: "Road beside the children's park",
    residentName: "Ayesha Malik",
    description: "There's a deep pothole right at the turn. My brother nearly fell off his bike last night because you can't see it in the dark."
  },
  {
    id: "test-roads-2",
    title: "Speed breaker needed",
    category: "Roads",
    location: "Street 5, near the mosque",
    residentName: "Imran Shah",
    description: "Bikes and cars pass very fast here when people are coming out after prayers. A speed breaker or even a warning sign would help a lot."
  },
  {
    id: "test-security-1",
    title: "Gate left open at night",
    category: "Security",
    location: "Back gate",
    residentName: "Nida Hussain",
    description: "I've seen the back gate open with no guard after 11 pm twice this week. Anyone can walk in. Please look into the night duty."
  },
  {
    id: "test-other-1",
    title: "Stray dogs near Block D",
    category: "Other",
    location: "Block D lawn",
    residentName: "Kamran Ali",
    description: "A group of stray dogs gathers here in the mornings and children are scared to wait for the school van. Please arrange a safe and humane solution."
  }
];

const notices = [
  {
    id: "test-notice-water",
    title: "Water supply shutdown",
    body: "Water will be off from 10 am to 1 pm for tank cleaning. Please store water in advance.",
    date: "2026-12-28",
    urgent: true
  },
  {
    id: "test-notice-meeting",
    title: "Monthly residents' meeting",
    body: "Meeting in the community hall after Maghrib. All residents are welcome.",
    date: "2027-01-03",
    urgent: false
  }
];

async function seed() {
  const batch = db.batch();
  const createdAt = new Date().toISOString();

  complaints.forEach((complaint) => {
    const ref = db.collection("complaints").doc(complaint.id);
    batch.set(ref, {
      userId: "test-data",
      title: complaint.title,
      category: complaint.category,
      location: complaint.location,
      residentName: complaint.residentName,
      description: complaint.description,
      status: "Pending",
      approval: "approved",
      upvotes: 0,
      votedBy: [],
      testData: true,
      createdAt
    });
  });

  notices.forEach((notice) => {
    const ref = db.collection("notices").doc(notice.id);
    batch.set(ref, {
      title: notice.title,
      body: notice.body,
      date: notice.date,
      urgent: notice.urgent,
      testData: true,
      createdAt
    });
  });

  await batch.commit();
  console.log(`Seeded ${complaints.length} complaints and ${notices.length} notices.`);
}

async function remove() {
  const batch = db.batch();
  complaints.forEach((complaint) =>
    batch.delete(db.collection("complaints").doc(complaint.id)));
  notices.forEach((notice) =>
    batch.delete(db.collection("notices").doc(notice.id)));
  await batch.commit();
  console.log(`Removed ${complaints.length} complaints and ${notices.length} notices.`);
}

const action = process.argv[2] === "remove" ? remove : seed;
action().catch((error) => {
  console.error("Test data operation failed:", error);
  process.exitCode = 1;
});
