import { AdminContactMessageReply } from "../admin-contact-message-reply";
import type { AdminContactMessage } from "../admin-dashboard.models";
import { DATE } from "../admin-dashboard-formatters";

const CONTACT_MAILTO_PREFIX = "mailto:";

export function ContactsTab({ messages }: { messages: AdminContactMessage[] }) {
  return (
    <section
      className="admin-dashboard-card"
      aria-labelledby="admin-contacts-title"
    >
      <div className="admin-dashboard-section-heading">
        <div>
          <span className="eyebrow">Bandeja de entrada</span>
          <h2 id="admin-contacts-title">Mensajes de contacto</h2>
        </div>
        <span>{messages.length}</span>
      </div>
      {messages.length ? (
        <div className="admin-contact-list">
          {messages.map((contact) => (
            <article className="admin-contact" key={contact.id}>
              <div className="admin-contact-heading">
                <div>
                  <h3>{contact.subject}</h3>
                  <p>
                    {contact.sender.username} ·{" "}
                    <a
                      href={
                        CONTACT_MAILTO_PREFIX +
                        encodeURIComponent(contact.sender.email)
                      }
                    >
                      {contact.sender.email}
                    </a>
                  </p>
                </div>
                <time dateTime={contact.createdAt}>
                  {DATE.format(new Date(contact.createdAt))}
                </time>
              </div>
              <p className="admin-contact-message">{contact.message}</p>
              <AdminContactMessageReply contact={contact} />
            </article>
          ))}
        </div>
      ) : (
        <p>Aún no han llegado mensajes.</p>
      )}
      <p className="admin-dashboard-note">
        Se muestran los 100 mensajes más recientes. Las respuestas se envían
        desde el buzón de IONOS; las respuestas recibidas se consultan en el
        webmail y no se leen desde esta aplicación. Si un envío queda sin
        confirmar, revisa el webmail antes de autorizar un reintento.
      </p>
    </section>
  );
}
