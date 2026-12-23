import { closeDialog, endSession, useApp } from '../store/app';
import { Modal } from '../components/Modal';

/** "End singing for now?": asked before ending, so a stray click doesn't end the night. */
export function EndSessionDialog() {
  const played = useApp((s) => s.session?.played.length ?? 0);
  const reserved = useApp((s) => s.queue.length);
  return (
    <Modal
      title="End singing?"
      onClose={closeDialog}
      footer={
        <>
          <button className="button button--ghost" onClick={closeDialog} autoFocus>Keep singing</button>
          <button className="button button--primary" onClick={() => endSession()}>End singing</button>
        </>
      }
    >
      <p className="end-session__text">
        {played > 0
          ? `You'll see tonight's summary (${played} ${played === 1 ? 'song' : 'songs'} sung).`
          : 'Nothing has been sung yet, so you go straight back to the song book.'}
        {reserved > 0 && ' Reserved songs stay reserved for next time.'}
      </p>
    </Modal>
  );
}
