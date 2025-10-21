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

  // Randomize and show 2-3 candidates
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
    faceapi.nets.ageGenderNet.loadFromUri("./models"),
    faceapi.nets.faceExpressionNet.loadFromUri("./models"),
  ]);

  const canvas = document.getElementById("canvas");
  canvas.style.left = videoFeedEl.offsetLeft;
  canvas.style.top = videoFeedEl.offsetTop;
  canvas.width = videoFeedEl.width;
  canvas.height = videoFeedEl.height;

  const statusMessage = document.getElementById("status-message");

  setInterval(async () => {
    let detections = await faceapi
      .detectAllFaces(videoFeedEl)
      .withFaceLandmarks()
      .withFaceDescriptors()
      .withAgeAndGender()
      .withFaceExpressions();

    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    detections = faceapi.resizeResults(detections, videoFeedEl);
    faceapi.draw.drawDetections(canvas, detections);
    faceapi.draw.drawFaceLandmarks(canvas, detections);

    if (Array.isArray(detections) && detections.length > 0) {
      currentDescriptor = Array.from(detections[0].descriptor);
      statusMessage.textContent =
        "✅ Face detected. You can now cast your vote.";
    } else {
      statusMessage.textContent = "⏳ Looking for your face...";
    }
  }, 300);
};

run();

document.getElementById("start-vote-btn").textContent = "Vote";

document.getElementById("capture-btn").addEventListener("click", async () => {
  const name = document.getElementById("name").value.trim();
  const admissionNumber = document.getElementById("admission").value.trim();

  if (!name || !admissionNumber) {
    alert("⚠️ Please enter your name and admission number.");
    return;
  }

  if (!selectedCandidate) {
    alert("⚠️ Please select a candidate.");
    return;
  }

  if (!currentDescriptor) {
    alert(
      "⚠️ No face detected yet. Make sure your face is visible to the camera."
    );
    return;
  }

  const payload = {
    name,
    admissionNumber,
    descriptor: currentDescriptor,
    candidate: selectedCandidate,
  };

  const resetUI = () => {
    document.getElementById("user-form").classList.remove("hidden");
    document.getElementById("candidate-list").classList.add("hidden");
    document.getElementById("webcam-section").classList.add("hidden");
    document.getElementById("name").value = "";
    document.getElementById("admission").value = "";
    document.getElementById("status-message").textContent = "";
    currentDescriptor = null;
    selectedCandidate = null;
  };

  try {
    const response = await fetch("http://localhost:5000/auth/vote", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    if (response.ok) {
      alert(`✅ Vote for ${selectedCandidate} cast successfully!`);
      resetUI();
    } else {
      alert("❌ " + result.error);
      if (result.error.toLowerCase().includes("already")) {
        resetUI();
      }
    }
  } catch (err) {
    console.error("Error voting:", err);
    alert("❌ Failed to connect to the server.");
  }
});
