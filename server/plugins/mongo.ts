/** Closes the MongoDB connection pool when the server shuts down. */
export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('close', async () => {
    await closeMongo()
  })
})
