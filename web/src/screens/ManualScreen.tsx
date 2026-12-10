import { api } from '../api';
import { useApp } from '../AppContext';
import { EntryForm } from '../components/EntryForm';

export function ManualScreen() {
  const { refreshLookups } = useApp();
  return (
    <section aria-labelledby="manual-h">
      <h1 id="manual-h" className="screen-title">Manual entry</h1>
      <EntryForm
        submitLabel="Save entry"
        savedMessage="Entry saved. The new names are in your lists."
        resetOnSave
        onSubmit={async (req) => {
          await api.createEntry(req);
          await refreshLookups();
        }}
      />
    </section>
  );
}
