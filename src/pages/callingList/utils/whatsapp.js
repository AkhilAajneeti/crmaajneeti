/**
 * The WhatsApp message a caller sends after the third unanswered attempt.
 *
 * Same wording as the branded template on the Deals screen, so a customer
 * gets one voice from the company whichever screen the message came from.
 *
 * The spec asks for an AUTOMATIC message. Sending one without a person
 * needs the WhatsApp Business API on the backend; until then this opens
 * WhatsApp with the message already written, so the caller's part is one tap.
 */
const digitsOf = (v) => String(v ?? "").replace(/\D/g, "");

export const whatsappTemplate = (lead, senderName) =>
  `Hello *${lead?.name || "Customer"}*,

Thank you for contacting us for your lead generation requirements.

I'm *${senderName || lead?.assignedUserName || "Team Member"}* from *AAJneeti Connect Ltd.*

Let me know when you're available so that we can discuss this in more detail.

*aajneeti.social*`;

export const whatsappLink = (lead, senderName) => {
  const phone = digitsOf(lead?.phoneNumber);
  if (!phone) return null;
  return `https://api.whatsapp.com/send/?phone=${phone}&text=${encodeURIComponent(
    whatsappTemplate(lead, senderName),
  )}`;
};
