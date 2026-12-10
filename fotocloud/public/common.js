const $ = s => document.querySelector(s);
const say = t => $('#msg').textContent = t;
async function api(url, body, method) {
  const opt = { method: method || (body ? 'POST' : 'GET') };
  if (body instanceof FormData) opt.body = body;
  else if (body) { opt.body = JSON.stringify(body); opt.headers = { 'Content-Type': 'application/json' }; }
  const r = await fetch(url, opt), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Erro');
  return j;
}
let models;
const loadModels = () => models ||= Promise.all(['ssdMobilenetv1', 'faceLandmark68Net', 'faceRecognitionNet']
  .map(n => faceapi.nets[n].loadFromUri('/models')));
async function findFaces(file) {
  await loadModels();
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const r = await faceapi.detectAllFaces(c, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
    .withFaceLandmarks().withFaceDescriptors();
  return r.map(d => ({ area: d.detection.box.area, face: Array.from(d.descriptor) }));
}
