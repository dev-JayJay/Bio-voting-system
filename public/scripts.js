let currentDescriptor = null;
let selectedCandidate = null;

const allCandidates = ["Candidate A", "Candidate B", "Candidate C"];
const candidateList = document.getElementById("candidate-list");
const candidatesContainer = document.getElementById("candidates");

document.getElementById("start-vote-btn").addEventListener("click", () => {
  const name = document.getElementById("name").value.trim();
  const admission = document.getElementById("admission").value.trim();

  if (!name || !admission) {
    alert("Please enter your name and admission number.");
    return;
  }

  // Randomize and show 2–3 candidates
  const selectedCandidates = allCandidates
    .sort(() => 0.5 - Math.random())
    .slice(0, 3);

  candidatesContainer.innerHTML = "";
  selectedCandidates.forEach((candidate) => {
    const btn = document.createElement("button");
    btn.textContent = candidate;
    btn.onclick = () => {
      selectedCandidate = candidate;
      candidateList.classList.add("hidden");
      document.getElementById("webcam-section").classList.remove("hidden");
    };
    candidatesContainer.appendChild(btn);
  });

  candidateList.classList.remove("hidden");
});

const run = async () => {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: true,
    audio: false,
  });

  const videoFeedEl = document.getElementById("video-feed");
  videoFeedEl.srcObject = stream;

  await Promise.all([
    faceapi.nets.ssdMobilenetv1.loadFromUri("./models"),
    faceapi.nets.faceLandmark68Net.loadFromUri("./models"),
    faceapi.nets.faceRecognitionNet.loadFromUri("./models"),
  ]);

  const canvas = document.getElementById("canvas");
  canvas.width = videoFeedEl.width;
  canvas.height = videoFeedEl.height;

  const statusMessage = document.getElementById("status-message");

  setInterval(async () => {
    let detections = await faceapi
      .detectAllFaces(videoFeedEl)
      .withFaceLandmarks()
      .withFaceDescriptors();

    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    detections = faceapi.resizeResults(detections, videoFeedEl);
    faceapi.draw.drawDetections(canvas, detections);

    if (detections.length > 0) {
      currentDescriptor = Array.from(detections[0].descriptor);
      statusMessage.textContent =
        "✅ Face detected. Click 'Capture and Vote' to continue.";
    } else {
      statusMessage.textContent = "⏳ Looking for your face...";
    }
  }, 300);
};

run();

document.getElementById("capture-btn").addEventListener("click", async () => {
  const name = document.getElementById("name").value.trim();
  const admissionNumber = document.getElementById("admission").value.trim();

  if (!name || !admissionNumber) return alert("Please fill your details.");
  if (!selectedCandidate) return alert("Please select a candidate.");
  if (!currentDescriptor) return alert("Face not detected yet.");

  // Step 1: Get WebAuthn challenge from server
  const challengeResp = await fetch("http://localhost:5000/auth/webauth/challenge", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ admissionNumber }),
  });

  const challengeData = await challengeResp.json();
  if (!challengeData.challenge) {
    alert("Failed to get fingerprint challenge.");
    return;
  }

  // Step 2: Trigger fingerprint auth
  const publicKey = {
    challenge: Uint8Array.from(atob(challengeData.challenge), (c) => c.charCodeAt(0)),
    userVerification: "preferred",
  };

  let fingerprint;
  try {
    const assertion = await navigator.credentials.get({ publicKey });
    fingerprint = {
      id: assertion.id,
      response: {
        clientDataJSON: btoa(
          String.fromCharCode(...new Uint8Array(assertion.response.clientDataJSON))
        ),
      },
      type: assertion.type,
    };
  } catch (err) {
    console.error("Fingerprint error:", err);
    alert("Fingerprint verification failed or cancelled.");
    return;
  }

  // Step 3: Send everything (face + fingerprint + vote)
  const payload = {
    name,
    admissionNumber,
    descriptor: currentDescriptor,
    candidate: selectedCandidate,
    fingerprint,
  };

  try {
    const response = await fetch("http://localhost:5000/auth/vote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json();

    if (response.ok) {
      alert(`✅ Vote for ${selectedCandidate} cast successfully!`);
      window.location.reload();
    } else {
      alert("❌ " + result.error);
    }
  } catch (err) {
    console.error("Error voting:", err);
    alert("❌ Failed to connect to the server.");
  }
});
