// Shape of the signed-in user in the sealed session (nuxt-auth-utils). Only the id, name and email: nothing secret.
declare module '#auth-utils' {
  interface User {
    id: string
    name: string
    email: string
  }
}

export {}
