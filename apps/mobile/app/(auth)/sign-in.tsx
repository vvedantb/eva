import { SignInScreen } from "@vvedantb/native-ui/auth";
import { SSO_PATH, SSO_SCHEME } from "@/config";
import { IconEva } from "@vvedantb/native-ui/brand";
import { useRouter } from "expo-router";
import { BackToDefaultEnvironment } from "@/env/EnvironmentSwitcher";

export default function SignIn() {
  const router = useRouter();
  return (
    <SignInScreen
      header={<IconEva title="Eva" size={40} />}
      title="Sign in to Eva"
      googleLabel="Continue with Google"
      signUpHref="/sign-up"
      errorDisplay="inline"
      footer={<BackToDefaultEnvironment onBeforeSwitch={() => router.replace("/")} />}
      scheme={SSO_SCHEME}
      redirectPath={SSO_PATH}
    />
  );
}
