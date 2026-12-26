import { SignUpScreen } from "@vvedantb/native-ui/auth";
import { SSO_PATH, SSO_SCHEME } from "@/config";
import { IconEva } from "@vvedantb/native-ui/brand";
import { useRouter } from "expo-router";
import { BackToDefaultEnvironment } from "@/env/EnvironmentSwitcher";

export default function SignUp() {
  const router = useRouter();
  return (
    <SignUpScreen
      header={<IconEva title="Eva" size={40} />}
      title="Create your account"
      googleLabel="Continue with Google"
      signInHref="/sign-in"
      minPasswordLength={8}
      errorDisplay="inline"
      footer={<BackToDefaultEnvironment onBeforeSwitch={() => router.replace("/")} />}
      scheme={SSO_SCHEME}
      redirectPath={SSO_PATH}
    />
  );
}
