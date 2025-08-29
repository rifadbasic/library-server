const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const app = express();
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const e = require("express");
dotenv.config();

const port = process.env.PORT || 3000;

var admin = require("firebase-admin");

const decoder = Buffer.from(process.env.FB_SERVICE_KEY, "base64").toString('utf8');
var serviceAccount = JSON.parse(decoder);
// Middleware
app.use(express.json());
app.use(cors());

// uri
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.xrkcnh7.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

const verifyFirebaseToken = async (req, res, next) => {
  const authorization = req.headers?.authorization;

  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res
      .status(401)
      .send({ error: true, message: "unauthorized access" });
  }

  const token = authorization.split(" ")[1];

  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    req.decoded = decodedToken;
    next();
  } catch (error) {
    return res
      .status(401)
      .send({ error: true, message: "unauthorized access" });
  }
};

const verifyTokenEmail = (req, res, next) => {
  const email = req.query.email;

  if (email !== req.decoded.email) {
    return res.status(403).send({ error: true, message: "forbidden access" });
  }
  next();
};

async function run() {
  try {
    // await client.connect();

    const database = client.db("book_Library");
    const booksCollection = database.collection("books");
    const usersCollection = database.collection("users");
    const borrowedBooksCollection = database.collection("borrowedBooks");

    // Create a new book
    app.get("/books", async (req, res) => {
      const cursor = booksCollection.find({});
      const books = await cursor.toArray();
      res.send(books);
    });

    app.post("/books", async (req, res) => {
      const book = req.body;
      const result = await booksCollection.insertOne(book);
      res.send(result);
    });

    // user data
    app.post("/users", async (req, res) => {
      const user = req.body;
      const result = await usersCollection.insertOne(user);
      res.send(result);
    });

    // borrow book
    app.post("/borrowedBooks", async (req, res) => {
      try {
        const borrowedBook = req.body;
        const bookObjectId = new ObjectId(borrowedBook.bookId);
        const book = await booksCollection.findOne({ _id: bookObjectId });

        let currentQuantity = book.quantity;
        if (typeof currentQuantity === "string") {
          currentQuantity = parseInt(currentQuantity);
          await booksCollection.updateOne(
            { _id: bookObjectId },
            { $set: { quantity: currentQuantity } }
          );
        }
        const insertResult = await borrowedBooksCollection.insertOne(
          borrowedBook
        );
        const updateResult = await booksCollection.updateOne(
          { _id: bookObjectId },
          { $inc: { quantity: -1 } }
        );
        res.send({
          success: true,
          message: "Book borrowed successfully",
          borrowInfo: insertResult,
          updatedBook: updateResult,
        });
      } catch (err) {
        console.error("Borrow Error:", err);
        res.status(500).send({
          message: "Internal Server Error",
          error: err.message,
        });
      }
    });

    // get borrowed books
    app.get(
      "/borrowedBooks",
      verifyFirebaseToken,
      verifyTokenEmail,
      async (req, res) => {
        const email = req.query.email;
        const query = {};

        if (email) {
          query.userEmail = email;
        }

        const cursor = borrowedBooksCollection.find(query);
        const borrowedBooks = await cursor.toArray();
        res.send(borrowedBooks);
      }
    );

    // update book data
    app.put("/books/:id", async (req, res) => {
      const filter = { _id: new ObjectId(req.params.id) };

      const updatedBook = req.body;
      Options = { upsert: true };
      const result = await booksCollection.updateOne(
        filter,
        { $set: updatedBook },
        Options
      );
      res.send(result);
    });

    app.delete("/borrowedBooks/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const borrowedBook = await borrowedBooksCollection.findOne({
          _id: new ObjectId(id),
        });

        const bookId = borrowedBook.bookId;
        const book = await booksCollection.findOne({
          _id: new ObjectId(bookId),
        });

        let currentQuantity = book.quantity;
        if (typeof currentQuantity === "string") {
          currentQuantity = parseInt(currentQuantity);
        }

        const updateResult = await booksCollection.updateOne(
          { _id: new ObjectId(bookId) },
          { $set: { quantity: currentQuantity + 1 } }
        );

        const deleteResult = await borrowedBooksCollection.deleteOne({
          _id: new ObjectId(id),
        });

        res.send({
          message: "Book returned successfully",
          updatedBook: updateResult,
          deletedBorrowedBook: deleteResult,
        });
      } catch (err) {
        console.error("Return Error:", err);
        res.status(500).send({
          message: "Internal Server Error",
          error: err.message,
        });
      }
    });

    // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log(
    //   "Pinged your deployment. You successfully connected to MongoDB!"
    // );
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("career code are cooking!");
});

app.listen(port, () => {
  console.log(`career code are listening on port ${port}`);
});
