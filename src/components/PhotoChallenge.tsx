/**
 * The camera in the break: the group-photo challenge, or "More photos".
 * Photos are taken automatically after 30 seconds, so everyone can get into the pose.
 * Photos are saved in this browser right away (delete them later in the photo list on Home).
 */
import { useEffect, useRef, useState } from 'react';
import { POSES } from '../poses';
import {
  addPhoto, anotherPhoto, finishPhotos, otherPose, PHOTO_SECONDS, removePhoto, skipChallenge, type Challenge, type Photo,
} from '../store/app';
import { Icon } from './Icon';

const MAX_WIDTH = 1280;
/** After a photo, the camera closes by itself after this many seconds (nobody has to walk back). */
const AUTO_DONE_SECONDS = 10;

function cameraError(error: unknown): string {
  const name = (error as { name?: string })?.name;
  if (name === 'NotAllowedError') return 'Camera access was blocked. Allow it in the address bar.';
  if (name === 'NotFoundError') return 'No camera found on this computer.';
  if (name === 'NotReadableError') return 'The camera is in use by another app.';
  return "Couldn't open the camera.";
}

export function PhotoChallenge({ challenge, singers }: { challenge: Challenge; singers: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [shot, setShot] = useState<Photo | null>(null);
  const [taken, setTaken] = useState(0);
  const [flash, setFlash] = useState(false);
  const [autoDone, setAutoDone] = useState<number | null>(null);

  // Open the camera while this is shown; always close it again.
  useEffect(() => {
    let cancelled = false;
    let opened: MediaStream | null = null;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser has no camera access.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((s) => {
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
        opened = s;
        setStream(s);
        setSeconds(PHOTO_SECONDS); // start the countdown once the camera works
      })
      .catch((e) => { if (!cancelled) setError(cameraError(e)); });
    return () => {
      cancelled = true;
      opened?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (video.current && stream && video.current.srcObject !== stream) {
      video.current.srcObject = stream;
      void video.current.play().catch(() => undefined);
    }
  }, [stream]);

  // Countdown, then the photo.
  useEffect(() => {
    if (seconds === null) return;
    if (seconds <= 0) {
      capture();
      setSeconds(null);
      return;
    }
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  // After a photo: count down, then carry on by itself.
  useEffect(() => {
    if (autoDone === null) return;
    if (autoDone <= 0) {
      finishPhotos();
      return;
    }
    const timer = setTimeout(() => setAutoDone(autoDone - 1), 1000);
    return () => clearTimeout(timer);
  }, [autoDone]);

  function capture() {
    const el = video.current;
    if (!el || !el.videoWidth) {
      setError("The camera didn't send a picture. Try again, or check the camera.");
      return;
    }
    const scale = Math.min(1, MAX_WIDTH / el.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(el.videoWidth * scale);
    canvas.height = Math.round(el.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Saved the normal way round (like any camera app): only the live preview is mirrored,
    // so text on shirts and signs reads correctly in the photo.
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    const photo = addPhoto(canvas.toDataURL('image/jpeg', 0.86));
    setShot(photo);
    setTaken((n) => n + 1);
    setFlash(true);
    setTimeout(() => setFlash(false), 350);
    setAutoDone(AUTO_DONE_SECONDS);
  }

  const retry = () => {
    setError(null);
    setSeconds(PHOTO_SECONDS);
  };

  const another = () => {
    setAutoDone(null);
    anotherPhoto();
    setShot(null);
    setSeconds(PHOTO_SECONDS);
  };

  const deleteShot = () => {
    setAutoDone(null);
    if (shot) void removePhoto(shot.id);
    setTaken((n) => Math.max(0, n - 1));
    setShot(null);
    setSeconds(PHOTO_SECONDS);
  };

  const pose = challenge.pose;
  const fittingPoses = POSES.filter((p) => p.people <= singers).length;
  const counting = seconds !== null;

  return (
    <div className="photo-challenge" role="dialog" aria-label="Group photo">
      <div className="photo-challenge__sheet">
        <section className="photo-challenge__pose">
          <span className="tab">{challenge.required ? 'PHOTO TIME 記念撮影' : 'MORE PHOTOS 記念撮影'}</span>
          <h2 className="photo-challenge__title">
            {challenge.required ? 'Group photo before the next song!' : 'Strike a pose!'}
          </h2>
          <p className="photo-challenge__intro">
            Get everyone in the picture{pose ? ' and do this pose' : ''}. The photo is taken automatically.
          </p>
          {pose && (
            <div className="pose-card">
              {pose.image && <img className="pose-card__image" src={pose.image} alt="" />}
              <div className="pose-card__text">
                <strong>{pose.text}</strong>
                <span>
                  {pose.people === 1 ? '1 person' : `${pose.people} people`}
                  {pose.people < singers ? ' · you decide who' : ''}
                </span>
              </div>
            </div>
          )}
          {fittingPoses > 1 && counting && (
            <button className="button button--ghost button--small" onClick={otherPose}>
              <Icon name="shuffle" size={16} /> Another pose
            </button>
          )}
          {taken > 0 && <p className="photo-challenge__count">{taken} {taken === 1 ? 'photo' : 'photos'} taken</p>}
        </section>

        <section className="photo-challenge__camera">
          <div className={`viewfinder${flash ? ' viewfinder--flash' : ''}`}>
            <video ref={video} muted playsInline className={shot ? 'is-hidden' : ''} />
            {shot && <img src={shot.url} alt="The photo you just took" />}
            {!stream && !error && <span className="viewfinder__message">Opening the camera…</span>}
            {error && <span className="viewfinder__message">{error}</span>}
            {counting && seconds > 3 && <span className="viewfinder__timer led">{String(seconds).padStart(2, '0')}</span>}
            {counting && seconds <= 3 && seconds > 0 && <span key={seconds} className="viewfinder__count led">{seconds}</span>}
          </div>

          <div className="photo-challenge__actions">
            {counting && (
              <button className="button" onClick={() => setSeconds(0)}>
                <Icon name="camera" size={18} /> Take it now
              </button>
            )}
            {shot && (
              <>
                <button className="button" onClick={deleteShot}>Delete this one</button>
                <button className="button" onClick={another}>
                  <Icon name="camera" size={18} /> Take another{challenge.required ? '' : ` (+${PHOTO_SECONDS} s)`}
                </button>
              </>
            )}
            {error && stream && (
              <button className="button" onClick={retry}>
                <Icon name="camera" size={18} /> Try again
              </button>
            )}
            {(shot || error || (!challenge.required && !counting)) && (
              <button className="button button--primary" onClick={finishPhotos}>
                {challenge.required ? 'Done, next song!' : 'Done'}
                {autoDone !== null && ` (${autoDone})`}
              </button>
            )}
          </div>

          {challenge.required && taken === 0 && (
            <button className="link-button photo-challenge__skip" onClick={skipChallenge}>Skip the photo this time</button>
          )}
          {!challenge.required && counting && (
            <button className="link-button photo-challenge__skip" onClick={finishPhotos}>Close the camera</button>
          )}
        </section>
      </div>
    </div>
  );
}
