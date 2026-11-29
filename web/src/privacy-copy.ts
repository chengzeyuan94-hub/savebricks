// Where photos go depends on the build: straight to the home computer, or through the hosted
// gateway, which may hand a photo to the third-party lego-moc service when the computer is off.
import { recognitionMode } from "./recognition-gateway";

export interface PrivacyCopy {
  consentTitle: string[];
  consentNote?: string;
  flowAlt: string;
  flow: string[];
}

export function privacyCopy(): PrivacyCopy {
  if (recognitionMode() === "gateway") {
    return {
      consentTitle: ["照片会发到识别服务", "可能经过第三方"],
      consentNote: "优先用家里的电脑识别；电脑不在线时，照片会发到第三方识别服务 lego.groundrl.com，对方会保存照片和识别记录。",
      flowAlt: "手机把照片发到识别服务：家里的电脑，或第三方云端识别",
      flow: [
        "照片先发到本产品的云端中转，中转只保存识别结果和照片指纹，用来避免同一张照片重复识别。",
        "家里的识别电脑在线时由它识别，识别完不保存照片。",
        "电脑不在线时，照片会发到第三方识别服务 lego.groundrl.com。对方会保存照片和识别记录，我们无法替你删除。请不要拍有人脸或家里隐私的画面。",
      ],
    };
  }
  return {
    consentTitle: ["照片会发到识别服务器，", "识别完立即删除"],
    flowAlt: "手机将照片发给识别服务器，识别后删除",
    flow: ["识别完立即删除，服务器不会保存。"],
  };
}
