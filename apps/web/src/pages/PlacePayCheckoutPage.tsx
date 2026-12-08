/** /pp/:token — o checkout do PlacePay pelo link (WhatsApp). O mesmo que abre por cima do vídeo na reunião. */
import { useParams } from "react-router-dom";
import { CheckoutPlacePay } from "@/components/placepay/Checkout";

export default function PlacePayCheckoutPage() {
  const { token = "" } = useParams();
  return <CheckoutPlacePay token={token} />;
}
