/** Feature 8: free WhatsApp share links (wa.me, no Business API). */

export function whatsappLink(mobile: string, message: string): string {
  const digits = mobile.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  return `https://wa.me/91${digits}?text=${encodeURIComponent(message)}`;
}

export function customerWhatsappMessage(args: {
  customerName: string;
  shopName: string;
  deliveryId: string;
  link: string;
}): string {
  return [
    `Hello ${args.customerName}, your delivery from ${args.shopName} (${args.deliveryId}) is being prepared.`,
    `Track it live on AayaKya and please share your location there: ${args.link}`,
    `No app needed. When the rider reaches, tell them the 4-digit code shown on your page.`,
  ].join("\n");
}

export function riderWhatsappMessage(args: {
  riderName: string;
  shopName: string;
  deliveryId: string;
  link: string;
}): string {
  return [
    `Hello ${args.riderName}, new delivery ${args.deliveryId} from ${args.shopName}.`,
    `Open your AayaKya rider link and tap Start delivery when you leave: ${args.link}`,
    `Keep the page open while riding. Complete with the customer's 4-digit code.`,
  ].join("\n");
}
