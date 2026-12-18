import { SignInScreen } from "@vvedantb/native-ui/auth";
import { SSO_PATH, SSO_SCHEME } from "@/config";
import { IconEva } from "@vvedantb/native-ui/brand";

export default function SignIn() {
  return (
    <SignInScreen
      header={<IconEva title="Eva" size={40} />}
      title="Sign in to Eva"
      googleLabel="Continue with Google"
      signUpHref="/sign-up"
      errorDisplay="inline"
      scheme={SSO_SCHEME}
      redirectPath={SSO_PATH}
    />
  );
}
