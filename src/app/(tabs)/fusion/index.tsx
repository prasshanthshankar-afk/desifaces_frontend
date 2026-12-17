import { Redirect, useLocalSearchParams } from "expo-router";
export default function LegacyVideoRoute() {
  const params = useLocalSearchParams();
  return <Redirect href={{pathname:"/(tabs)/creator",params:{...params,tab:"video"}} as any}/>;
}
